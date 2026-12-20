import { and, eq } from 'drizzle-orm';
import { db } from './client';
import { checkoutSessions, donations, donors } from './schema';
import { getProgramPackages } from './donations';
import { programsData } from '../../data/programs';
import { veraPayConfigured } from '../verapay';
import { CheckoutError, checkoutEnabled, donorInput, hashToken, isCheckoutProgram, makeSnapshot, requireToken, type CheckoutSnapshot } from '../checkout';

export async function findCheckout(token: unknown) {
  const hash = hashToken(requireToken(token));
  const [row] = await db.select({ session: checkoutSessions, donation: donations })
    .from(checkoutSessions).innerJoin(donations, eq(checkoutSessions.donationId, donations.id))
    .where(eq(checkoutSessions.tokenHash, hash)).limit(1);
  if (!row) throw new CheckoutError('Instruksi pembayaran tidak ditemukan. Periksa tautan Anda.', 404);
  return row;
}

export function publicCheckout(row: Awaited<ReturnType<typeof findCheckout>>) {
  return {
    code: row.donation.kodeTransaksi, status: row.donation.statusPembayaran,
    snapshot: row.session.snapshot, hasProof: Boolean(row.session.proofKey),
    correctionReason: row.session.correctionReason,
    createdAt: row.session.createdAt,
  };
}

const CAMPAIGN_TARGETS: Record<string, string> = {
  'air-bersih': 'Sedekah Jariyah Air Bersih',
  'listrik-stabil': 'Satu Tiang, Seribu Cahaya (Listrik Stabil)',
  'pembangunan-masjid': 'Pembangunan Masjid Khairu Ummah Sughro',
};

export async function createCheckout(input: Record<string, unknown>, userAgent: string | null, sourceUrl: string) {
  const token = requireToken(input.token);
  const tokenHash = hashToken(token);
  const person = donorInput(input);
  if (!isCheckoutProgram(input.program)) throw new CheckoutError('Program tidak tersedia.');
  const program = programsData[input.program];
  const rawTujuan = typeof input.tujuan === 'string' ? input.tujuan.trim().toLowerCase() : '';
  const targetSlug = Object.prototype.hasOwnProperty.call(CAMPAIGN_TARGETS, rawTujuan) ? rawTujuan : null;
  const selection = {
    program: input.program, ...(targetSlug ? { tujuan: targetSlug } : {}), packageId: input.packageId, mode: input.mode,
    quantity: input.mode === 'package' ? Number(input.quantity) : 1,
    amount: input.mode === 'custom' ? Number(input.amount) : null,
    ...person,
    ...(input.paymentMethod === 'verapay' ? { paymentMethod: 'verapay' } : {}),
  };
  const requestHash = hashToken(JSON.stringify(selection));
  // Return the original snapshot on retries, even if CMS prices have since changed.
  const existing = await db.select().from(checkoutSessions).where(eq(checkoutSessions.tokenHash, tokenHash)).limit(1);
  if (existing[0]) {
    if (existing[0].requestHash !== requestHash) throw new CheckoutError('Pilihan berubah. Buat instruksi pembayaran baru.', 409);
    return publicCheckout(await findCheckout(token));
  }
  if (!checkoutEnabled(program.slug) && !(input.paymentMethod === 'verapay' && veraPayConfigured())) throw new CheckoutError('Checkout ini belum diaktifkan.', 503);
  const config = await getProgramPackages(program.slug);
  const snapshot = makeSnapshot(program.slug, program.title, config?.packages || program.packages, input);
  const attribution: Record<string, string> = {};
  const rawAttribution = input.attribution && typeof input.attribution === 'object' ? input.attribution as Record<string, unknown> : {};
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'fbp', 'fbc']) {
    if (typeof rawAttribution[key] === 'string') attribution[key] = rawAttribution[key].slice(0, 255);
  }
  try {
    await db.transaction(async tx => {
      // The primary key serializes concurrent requests before any donor/donation insert.
      await tx.insert(checkoutSessions).values({ tokenHash, requestHash, snapshot, attribution });
      let [donor] = await tx.select().from(donors).where(eq(donors.noWhatsapp, person.phone)).limit(1);
      let donorId = donor?.id;
      if (!donorId) {
        const [insert] = await tx.insert(donors).values({ namaLengkap: person.name, noWhatsapp: person.phone, namaTampilan: 'Hamba Allah' });
        donorId = insert.insertId;
      }
      const [insert] = await tx.insert(donations).values({
        kodeTransaksi: `GVF-C-${tokenHash.slice(0, 24).toUpperCase()}`, donorId,
        programTujuan: targetSlug || snapshot.program, nominal: snapshot.amount, nominalTotal: snapshot.amount,
        kodeUnik: 0, akadPeruntukan: (targetSlug ? CAMPAIGN_TARGETS[targetSlug] : snapshot.purpose).slice(0, 100),
        statusPembayaran: 'menunggu_pembayaran', sumberLeads: 'website_checkout', metodePembayaran: snapshot.paymentMethod === 'verapay' ? 'VeraPay' : 'BSI Transfer',
        campaignUtm: attribution.utm_campaign?.slice(0, 150),
        metaFbp: /^fb\.1\.\d+\.\d+$/.test(attribution.fbp || '') ? attribution.fbp : null,
        metaFbc: /^fb\.1\.\d+\..+$/.test(attribution.fbc || '') ? attribution.fbc : null,
        metaUserAgent: userAgent?.slice(0, 1000), metaSourceUrl: sourceUrl,
        catatanTransaksi: snapshot.mode === 'custom'
          ? `Nominal lainnya: ${snapshot.purpose}`
          : `Paket: ${snapshot.purpose} x${snapshot.quantity}`,
      });
      await tx.update(checkoutSessions).set({ donationId: insert.insertId }).where(eq(checkoutSessions.tokenHash, tokenHash));
    });
  } catch (error) {
    const [winner] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.tokenHash, tokenHash)).limit(1);
    if (!winner) throw error;
    if (winner.requestHash !== requestHash) throw new CheckoutError('Pilihan berubah. Buat instruksi pembayaran baru.', 409);
  }
  return publicCheckout(await findCheckout(token));
}

export async function saveCheckoutProof(token: string, upload: () => Promise<{ key: string; mime: string }>) {
  const hash = hashToken(requireToken(token));
  await db.transaction(async tx => {
    const [session] = await tx.select().from(checkoutSessions).where(eq(checkoutSessions.tokenHash, hash)).for('update');
    if (!session?.donationId) throw new CheckoutError('Instruksi pembayaran tidak ditemukan.', 404);
    if (session.snapshot.paymentMethod === 'verapay') throw new CheckoutError('Pembayaran otomatis tidak memerlukan bukti transfer.', 409);
    const [donation] = await tx.select().from(donations).where(eq(donations.id, session.donationId)).for('update');
    if (!donation) throw new CheckoutError('Transaksi tidak ditemukan.', 404);
    if (session.proofKey && ['menunggu_verifikasi', 'lunas'].includes(donation.statusPembayaran)) return;
    if (!['menunggu_pembayaran', 'perlu_perbaikan'].includes(donation.statusPembayaran)) throw new CheckoutError('Transaksi ini tidak menerima unggahan bukti.', 409);
    const proof = await upload();
    await tx.update(checkoutSessions).set({ proofKey: proof.key, proofMime: proof.mime, correctionReason: null }).where(eq(checkoutSessions.tokenHash, hash));
    await tx.update(donations).set({
      buktiTransferUrl: `/api/kontribusi/bukti/${donation.kodeTransaksi}${proof.mime === 'application/pdf' ? '.pdf' : ''}`,
      statusPembayaran: 'menunggu_verifikasi',
    }).where(and(eq(donations.id, donation.id), eq(donations.statusPembayaran, donation.statusPembayaran)));
  });
  return publicCheckout(await findCheckout(token));
}

export async function correctCheckoutProof(donationId: number, reason: string) {
  if (!reason.trim() || reason.length > 500) throw new CheckoutError('Isi alasan perbaikan bukti, maksimal 500 karakter.');
  await db.transaction(async tx => {
    const [session] = await tx.select().from(checkoutSessions).where(eq(checkoutSessions.donationId, donationId)).for('update');
    if (!session?.proofKey) throw new CheckoutError('Bukti checkout tidak ditemukan.', 404);
    const [donation] = await tx.select().from(donations).where(eq(donations.id, donationId)).for('update');
    if (donation?.statusPembayaran !== 'menunggu_verifikasi') throw new CheckoutError('Hanya bukti menunggu verifikasi yang dapat diminta perbaikan.', 409);
    await tx.update(checkoutSessions).set({ correctionReason: reason.trim() }).where(eq(checkoutSessions.donationId, donationId));
    await tx.update(donations).set({ statusPembayaran: 'perlu_perbaikan' }).where(eq(donations.id, donationId));
  });
}

export type { CheckoutSnapshot };
