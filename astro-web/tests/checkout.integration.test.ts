import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { db, pool } from '../src/lib/db/client';
import { checkoutSessions, checkoutPayments, donations, donors, pageSections } from '../src/lib/db/schema';
import { createCheckout, findCheckout, saveCheckoutProof, correctCheckoutProof } from '../src/lib/db/checkouts';
import { verifyDonationStatus, getVerifiedDonationSum } from '../src/lib/db/donations';
import { programsData } from '../src/data/programs';
import { PROGRAM_SLUGS } from '../src/lib/checkout';
import { POST as createApi } from '../src/pages/api/kontribusi/create';
import { POST as proofApi } from '../src/pages/api/kontribusi/proof';
import { POST as statusApi } from '../src/pages/api/kontribusi/status';
import { POST as preferencesApi } from '../src/pages/api/kontribusi/preferences';
import { GET as proofDownload } from '../src/pages/api/kontribusi/bukti/[code]';
import { minioClient } from '../src/lib/storage';
import { createSessionToken } from '../src/lib/auth';
import { Readable } from 'node:stream';
import { prepareVeraPayPayment } from '../src/lib/db/verapay-payments';
import { POST as veraPayHook } from '../src/pages/api/webhook/v1/verapay';

const url = new URL(process.env.DATABASE_URL || 'http://invalid');
if (url.hostname !== '127.0.0.1' || url.port !== '33317' || url.pathname !== '/gvf_checkout_test') throw new Error('Integration tests require the isolated gvf_checkout_test database on 127.0.0.1:33317.');
process.env.CHECKOUT_V2_ENABLED = 'true'; process.env.CHECKOUT_PROGRAMS = PROGRAM_SLUGS.join(',');
process.env.CHECKOUT_PROOF_KEY = 'a'.repeat(64);
const ownedTokens: string[] = [];
const ownedDonors: number[] = [];
const ownedSections: number[] = [];
const token = () => { const value = randomBytes(32).toString('hex'); ownedTokens.push(value); return value; };
const input = (program = 'sedekah', mode = 'package') => ({ token: token(), program, mode, packageId: programsData[program].packages[0].id, quantity: 2, amount: 54321, name: 'Donatur Uji', phone: `628${Date.now().toString().slice(-10)}` });

after(async () => {
  for (const t of ownedTokens) {
    try {
      const row = await findCheckout(t);
      ownedDonors.push(row.donation.donorId);
      await db.delete(checkoutPayments).where(eq(checkoutPayments.tokenHash, row.session.tokenHash));
      await db.delete(checkoutSessions).where(eq(checkoutSessions.tokenHash, row.session.tokenHash));
      await db.delete(donations).where(eq(donations.id, row.donation.id));
    } catch { /* Failed requests have no checkout to remove. */ }
  }
  if (ownedSections.length) await db.delete(pageSections).where(inArray(pageSections.id, ownedSections));
  if (ownedDonors.length) await db.delete(donors).where(inArray(donors.id, ownedDonors));
  await pool.end();
});

test('dua jalur donasi per program membuat transaksi sebelum bukti', async () => {
  for (const slug of PROGRAM_SLUGS) for (const mode of ['package', 'custom']) {
    const i = input(slug, mode);
    const result = await createCheckout(i, 'integration-test', 'http://localhost/kontribusi/' + slug);
    assert.equal(result.status, 'menunggu_pembayaran'); assert.equal(result.hasProof, false);
    assert.equal(result.snapshot.mode, mode);
    if (mode === 'custom') assert.equal(result.snapshot.amount, 54321);
  }
});
test('retry bersamaan menghasilkan satu transaksi dan tidak menerima payload berbeda', async () => {
  const i = input();
  const results = await Promise.all([createCheckout(i, null, ''), createCheckout(i, null, ''), createCheckout(i, null, '')]);
  assert.equal(new Set(results.map(r => r.code)).size, 1);
  await assert.rejects(createCheckout({ ...i, quantity: 3 }, null, ''), /Pilihan berubah/);
});
test('CMS digunakan oleh server, snapshot bertahan setelah harga diubah', async () => {
  const i = input();
  const customPackage = { ...programsData.sedekah.packages[0], id: 'test-server-package', priceAmount: '123.000' };
  const [insert] = await db.insert(pageSections).values({ pageSlug: 'sedekah', sectionKey: 'prog_pricing', title: 'Checkout integration fixture', content: { packages: [customPackage] } });
  ownedSections.push(insert.insertId);
  const result = await createCheckout({ ...i, packageId: customPackage.id }, null, '');
  assert.equal(result.snapshot.amount, 246000);
  await db.update(pageSections).set({ content: { packages: [{ ...customPackage, priceAmount: '500.000' }] } }).where(eq(pageSections.id, insert.insertId));
  const retry = await createCheckout({ ...i, packageId: customPackage.id }, null, '');
  assert.equal(retry.snapshot.amount, 246000);
  await db.delete(pageSections).where(eq(pageSections.id, insert.insertId));
});
test('unggah, perbaikan bukti, lunas dan retry tidak menggandakan total', async () => {
  const before = await getVerifiedDonationSum(['sedekah']);
  const i = input(); await createCheckout(i, null, '');
  const original = await findCheckout(i.token);
  await assert.rejects(saveCheckoutProof(i.token, async () => { throw new Error('storage unavailable'); }), /storage unavailable/);
  assert.equal((await findCheckout(i.token)).donation.statusPembayaran, 'menunggu_pembayaran');
  assert.equal(await verifyDonationStatus(original.donation.id, 'lunas', 'Test'), false);
  let uploads = 0;
  const upload = async () => { uploads++; return { key: 'test/encrypted.bin', mime: 'image/png' }; };
  const first = await saveCheckoutProof(i.token, upload);
  assert.equal(first.status, 'menunggu_verifikasi');
  await saveCheckoutProof(i.token, upload); assert.equal(uploads, 1);
  assert.equal((await getVerifiedDonationSum(['sedekah'])).totalNominal, before.totalNominal);
  await correctCheckoutProof(original.donation.id, 'Nominal bukti tidak terbaca');
  const correction = await findCheckout(i.token);
  assert.equal(correction.donation.statusPembayaran, 'perlu_perbaikan');
  assert.equal(correction.session.correctionReason, 'Nominal bukti tidak terbaca');
  assert.equal(await verifyDonationStatus(original.donation.id, 'lunas', 'Test'), false);
  await saveCheckoutProof(i.token, upload); assert.equal(uploads, 2);
  const approvals = await Promise.all([verifyDonationStatus(original.donation.id, 'lunas', 'Test'), verifyDonationStatus(original.donation.id, 'lunas', 'Test')]);
  assert.deepEqual(approvals, [true, true]);
  await saveCheckoutProof(i.token, upload); assert.equal(uploads, 2);
  const after = await getVerifiedDonationSum(['sedekah']);
  assert.equal(after.totalNominal - before.totalNominal, original.donation.nominalTotal);
});
test('token salah tidak dapat membaca atau mengunggah bukti', async () => {
  await assert.rejects(findCheckout('public-code'));
  await assert.rejects(findCheckout(token()), /tidak ditemukan/);
  await assert.rejects(saveCheckoutProof(token(), async () => { throw new Error('must not upload'); }), /tidak ditemukan/);
});

test('API lengkap: buat, unggah terenkripsi sekali, preferensi dan akses bukti admin', async () => {
  const i = input('wakaf', 'custom');
  const request = (path: string, body?: BodyInit, origin = 'http://localhost') => new Request(`http://localhost/api/kontribusi/${path}`, {
    method: 'POST', headers: { Origin: origin, Authorization: `Bearer ${i.token}` }, body,
  });
  const blocked = await createApi({ request: request('create', JSON.stringify(i), 'https://other.invalid'), clientAddress: 'api-test' } as any);
  assert.equal(blocked.status, 403);
  const created = await createApi({ request: request('create', JSON.stringify({ ...i, attribution: { utm_campaign: 'checkout-test' } })), clientAddress: 'api-test' } as any);
  assert.equal(created.status, 201);
  const data = (await created.json()).data;
  const publicStatus = await statusApi({ request: request('status') } as any);
  assert.equal(publicStatus.status, 200);
  assert.ok(!(await publicStatus.text()).includes('628'));
  let encrypted = Buffer.alloc(0);
  let writes = 0;
  const oldPut = minioClient.putObject; const oldGet = minioClient.getObject;
  minioClient.putObject = async (_bucket: string, _key: string, bytes: any) => { writes++; encrypted = Buffer.from(bytes); return { etag: 'test', versionId: null }; };
  minioClient.getObject = async () => Readable.from(encrypted);
  const plain = Buffer.from('%PDF-1.7 sample test proof');
  try {
    const fileForm = () => { const fd = new FormData(); fd.append('bukti', new File([plain], 'bukti.pdf', { type: 'application/pdf' })); return fd; };
    const response = await proofApi({ request: request('proof', fileForm()), clientAddress: 'api-test' } as any);
    assert.equal(response.status, 200); assert.equal((await response.json()).data.status, 'menunggu_verifikasi');
    assert.ok(!encrypted.includes(plain));
    const retry = await proofApi({ request: request('proof', fileForm()), clientAddress: 'api-test' } as any);
    assert.equal(retry.status, 200); assert.equal(writes, 1);
    const preferences = await preferencesApi({ request: request('preferences', JSON.stringify({ prayer: 'Semoga bermanfaat', publicName: 'Donatur Uji Publik' })) } as any);
    assert.equal(preferences.status, 200);
    assert.equal((await findCheckout(i.token)).donation.atasNamaNiat, 'Donatur Uji Publik');
    const anon = await proofDownload({ cookies: { get: () => null }, params: { code: data.code } } as any);
    assert.equal(anon.status, 401);
    const session = createSessionToken({ id: 1, name: 'Test Admin', role: 'superadmin', username: 'test' });
    const admin = await proofDownload({ cookies: { get: () => ({ value: session }) }, params: { code: data.code } } as any);
    assert.equal(admin.status, 200); assert.deepEqual(Buffer.from(await admin.arrayBuffer()), plain);
  } finally { minioClient.putObject = oldPut; minioClient.getObject = oldGet; }
});

test('VeraPay: tagihan tunggal, callback palsu tidak melunaskan, status server terverifikasi idempoten', async () => {
  Object.assign(process.env, { VERAPAY_API_URL: 'https://gateway.example.test', VERAPAY_PROJECT_ID: '44054717', VERAPAY_PREFIX: 'VLR-GVF', VERAPAY_API_KEY: 'test-key', META_CAPI_ACCESS_TOKEN: '' });
  const originalFetch = globalThis.fetch;
  let remoteStatus = 'pending'; let remoteAmount = '54321.00'; let creates = 0; let orderId = '';
  const i = { ...input('sedekah', 'custom'), paymentMethod: 'verapay' };
  globalThis.fetch = async (url, options) => {
    assert.ok(String(url).startsWith('https://gateway.example.test/api/v1/'));
    if (String(url).endsWith('/pay')) {
      creates++; const payload = JSON.parse(String(options?.body)); orderId = payload.order_id;
      assert.equal(payload.gross_amount, 54321); assert.equal(payload.project_id, '44054717');
      return Response.json({ code: 200, data: { order_id: orderId, snap_redirect_url: 'https://app.sandbox.midtrans.com/snap/v4/redirection/test-token' } });
    }
    assert.ok(String(url).endsWith('/sync'));
    return Response.json({ order_id: orderId, transaction_status: remoteStatus, raw_response: { order_id: orderId, transaction_status: remoteStatus, gross_amount: remoteAmount, currency: 'IDR' } });
  };
  const notify = () => veraPayHook({ clientAddress: 'gateway-test', request: new Request('https://globalvillagefund.org/api/webhook/v1/verapay', { method: 'POST', body: JSON.stringify({ project_id: '44054717', order_id: orderId, transaction_status: 'settlement', gross_amount: 54321 }) }) } as any);
  const clearDebounce = async () => { const row = await findCheckout(i.token); await db.update(checkoutPayments).set({ checkedAt: null }).where(eq(checkoutPayments.tokenHash, row.session.tokenHash)); };
  try {
    await createCheckout(i, null, '');
    await Promise.all([prepareVeraPayPayment(i.token), prepareVeraPayPayment(i.token)]);
    assert.equal(creates, 1);
    await assert.rejects(saveCheckoutProof(i.token, async () => ({ key: 'must-not-upload', mime: 'image/png' })), /tidak memerlukan/);
    assert.equal((await notify()).status, 200);
    assert.equal((await findCheckout(i.token)).donation.statusPembayaran, 'menunggu_pembayaran');
    remoteStatus = 'settlement'; remoteAmount = '1.00'; await clearDebounce();
    assert.equal((await notify()).status, 502);
    assert.equal((await findCheckout(i.token)).donation.statusPembayaran, 'menunggu_pembayaran');
    remoteAmount = '54321.00'; await clearDebounce();
    assert.equal((await notify()).status, 200);
    const paid = await findCheckout(i.token);
    assert.equal(paid.donation.statusPembayaran, 'lunas');
    const [person] = await db.select().from(donors).where(eq(donors.id, paid.donation.donorId));
    await notify(); await notify();
    const [afterRetry] = await db.select().from(donors).where(eq(donors.id, paid.donation.donorId));
    assert.equal(afterRetry.totalDonasiAkumulasi, person.totalDonasiAkumulasi);
    assert.equal(afterRetry.frekuensiDonasi, person.frekuensiDonasi);
  } finally { globalThis.fetch = originalFetch; }
});
