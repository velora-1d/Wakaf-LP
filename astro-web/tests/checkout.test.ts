import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { programsData } from '../src/data/programs';
import { makeSnapshot, donorInput, hashToken, requireToken, packagePrice, encryptProof, decryptProof, proofMime, PROGRAM_SLUGS } from '../src/lib/checkout';
import { limitedBody, limitCheckoutRequests, sameOrigin } from '../src/lib/checkout-http';
import { verifiedPaymentStatus, paymentUrl } from '../src/lib/verapay';

test('empat program mempertahankan harga paket dan menerima nominal lainnya', () => {
  for (const slug of PROGRAM_SLUGS) {
    const program = programsData[slug];
    for (const pkg of program.packages) {
      const common = { packageId: pkg.id };
      if (packagePrice(pkg)) {
        const fixed = makeSnapshot(slug, program.title, program.packages, { ...common, mode: 'package', quantity: 2, amount: 1 });
        assert.equal(fixed.amount, packagePrice(pkg) * 2);
        assert.equal(fixed.bank.accountNumber, '7142263763');
      } else {
        assert.throws(() => makeSnapshot(slug, program.title, program.packages, { ...common, mode: 'package', quantity: 1 }));
      }
      const custom = makeSnapshot(slug, program.title, program.packages, { ...common, mode: 'custom', quantity: 1000, amount: 123456 });
      assert.equal(custom.amount, 123456); assert.equal(custom.quantity, 1);
      assert.equal(custom.purpose, pkg.title);
    }
  }
});
test('nominal, mode, paket dan jumlah yang tidak valid ditolak', () => {
  const p = programsData.sedekah;
  const base = { packageId: p.packages[0].id, mode: 'custom' };
  for (const amount of ['', 0, -1, 9999, 10000.5, Infinity, Number.MAX_SAFE_INTEGER + 1, 'abc']) {
    assert.throws(() => makeSnapshot('sedekah', p.title, p.packages, { ...base, amount }));
  }
  for (const quantity of [0, -1, 1.5, 10001]) assert.throws(() => makeSnapshot('sedekah', p.title, p.packages, { ...base, mode: 'package', quantity }));
  assert.throws(() => makeSnapshot('sedekah', p.title, p.packages, { ...base, packageId: 'unknown', amount: 10000 }));
  assert.throws(() => makeSnapshot('sedekah', p.title, p.packages, { ...base, mode: 'invalid', amount: 10000 }));
});
test('persentase zakat tidak diubah menjadi nominal rupiah paket', () => {
  assert.equal(packagePrice(programsData.zakat.packages[1]), 0);
});
test('identitas dan token tervalidasi', () => {
  assert.deepEqual(donorInput({ name: ' Donatur ', phone: '0812-1234-5678' }), { name: 'Donatur', phone: '6281212345678' });
  assert.throws(() => donorInput({ name: '', phone: 'abc' }));
  assert.throws(() => requireToken('GVF-public-code'));
  assert.equal(hashToken('secret').length, 64);
});
test('bukti terenkripsi dan modifikasi ciphertext ditolak', () => {
  const key = randomBytes(32); const plain = Buffer.from('%PDF-1.7 contoh');
  const encrypted = encryptProof(plain, key);
  assert.ok(!encrypted.includes(plain));
  assert.deepEqual(decryptProof(encrypted, key), plain);
  encrypted[encrypted.length - 1] ^= 1;
  assert.throws(() => decryptProof(encrypted, key));
  assert.equal(proofMime(plain), 'application/pdf');
  assert.equal(proofMime(Buffer.from('<html>fake.jpg</html>')), null);
});
test('batas ukuran tetap berlaku meskipun Content-Length tidak diberikan', async () => {
  await assert.rejects(limitedBody(new Request('http://localhost', { method: 'POST', body: 'a'.repeat(50) }), 10));
});
test('percobaan berulang dibatasi', () => {
  const address = randomBytes(8).toString('hex');
  for (let i = 0; i < 30; i++) limitCheckoutRequests(address);
  assert.throws(() => limitCheckoutRequests(address));
});
test('asal browser tetap valid saat adapter menormalkan hostname internal', () => {
  assert.doesNotThrow(() => sameOrigin(new Request('http://localhost:4337/api', { headers: { Origin: 'http://127.0.0.1:4337', 'Sec-Fetch-Site': 'same-origin' } })));
  assert.throws(() => sameOrigin(new Request('http://localhost:4337/api', { headers: { Origin: 'https://other.invalid', 'Sec-Fetch-Site': 'cross-site' } })));
});
test('VeraPay memvalidasi nominal, mata uang, capture fraud dan alamat pembayaran', () => {
  const raw = { order_id: 'VLR-GVF-test', currency: 'IDR', gross_amount: '10000.00', transaction_status: 'capture', fraud_status: 'challenge' };
  const result = { order_id: raw.order_id, transaction_status: 'capture', raw_response: raw };
  assert.equal(verifiedPaymentStatus(result, raw.order_id, 10000), 'pending');
  raw.fraud_status = 'accept'; assert.equal(verifiedPaymentStatus(result, raw.order_id, 10000), 'capture');
  raw.currency = 'USD'; assert.throws(() => verifiedPaymentStatus(result, raw.order_id, 10000));
  assert.throws(() => paymentUrl('javascript:alert(1)'));
  assert.throws(() => paymentUrl('https://untrusted.invalid/payment'));
});
