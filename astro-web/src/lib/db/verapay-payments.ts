import { eq } from 'drizzle-orm';
import { db } from './client';
import { checkoutPayments, checkoutSessions, donations, donors } from './schema';
import { findCheckout } from './checkouts';
import { CheckoutError } from '../checkout';
import { paymentUrl, veraPayConfig, veraPayRequest, verifiedPaymentStatus } from '../verapay';

export async function getVeraPayPayment(tokenHash: string) {
  const [payment] = await db.select().from(checkoutPayments).where(eq(checkoutPayments.tokenHash, tokenHash)).limit(1);
  return payment ? { orderId: payment.orderId, redirectUrl: payment.redirectUrl, status: payment.status } : null;
}

export async function prepareVeraPayPayment(token: string) {
  const row = await findCheckout(token);
  if (row.session.snapshot.paymentMethod !== 'verapay') throw new CheckoutError('Transaksi ini menggunakan transfer manual.', 409);
  const config = veraPayConfig();
  await db.transaction(async tx => {
    const [session] = await tx.select().from(checkoutSessions).where(eq(checkoutSessions.tokenHash, row.session.tokenHash)).for('update');
    const [existing] = await tx.select().from(checkoutPayments).where(eq(checkoutPayments.tokenHash, row.session.tokenHash));
    if (existing?.redirectUrl) return;
    const orderId = `${config.prefix}-${row.session.tokenHash.slice(0, 28).toUpperCase()}`;
    if (!existing) await tx.insert(checkoutPayments).values({ tokenHash: row.session.tokenHash, orderId, projectId: config.project });
    const [person] = await tx.select().from(donors).where(eq(donors.id, row.donation.donorId));
    if (!person || !session) throw new CheckoutError('Data donasi tidak ditemukan.', 404);
    let invoice;
    try {
      const customerEmail =
        person.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(person.email.trim())
          ? person.email.trim()
          : 'donatur@globalvillagefund.org';
      const result = await veraPayRequest('/pay', {
        project_id: config.project, order_id: orderId, gross_amount: session.snapshot.amount,
        customer_name: person.namaLengkap, customer_email: customerEmail, item_name: session.snapshot.purpose,
      });
      invoice = result.data;
    } catch (error) {
      // A timeout can occur after the provider creates an invoice. Recover the same order.
      const list = await veraPayRequest(`/transactions?project_id=${encodeURIComponent(config.project)}`);
      invoice = Array.isArray(list.data) ? list.data.find((p: any) => p.order_id === orderId && String(p.project_id) === config.project && Number(p.gross_amount) === session.snapshot.amount) : null;
      if (!invoice) throw error;
    }
    if (invoice?.order_id !== orderId) throw new CheckoutError('Nomor tagihan VeraPay tidak sesuai.', 502);
    const redirect = paymentUrl(invoice.snap_redirect_url);
    await tx.update(checkoutPayments).set({ redirectUrl: redirect }).where(eq(checkoutPayments.tokenHash, row.session.tokenHash));
  });
  return getVeraPayPayment(row.session.tokenHash);
}

export async function synchronizeVeraPayPayment(orderId: string) {
  const [payment] = await db.select().from(checkoutPayments).where(eq(checkoutPayments.orderId, orderId)).limit(1);
  if (!payment) throw new CheckoutError('Tagihan tidak ditemukan.', 404);
  const config = veraPayConfig();
  if (payment.projectId !== config.project) throw new CheckoutError('Proyek pembayaran tidak sesuai.', 409);
  const [session] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.tokenHash, payment.tokenHash)).limit(1);
  if (!session?.donationId || session.snapshot.paymentMethod !== 'verapay') throw new CheckoutError('Sesi otomatis tidak ditemukan.', 404);
  if (['settlement', 'capture'].includes(payment.status)) return;
  if (payment.checkedAt && Date.now() - payment.checkedAt.getTime() < 5000) return;
  // Sync can forward another callback itself. Debounce before calling it to prevent recursion.
  await db.update(checkoutPayments).set({ checkedAt: new Date() }).where(eq(checkoutPayments.tokenHash, payment.tokenHash));
  let status: string;
  try {
    const authoritative = await veraPayRequest(`/transactions/${encodeURIComponent(orderId)}/sync`);
    status = verifiedPaymentStatus(authoritative, orderId, session.snapshot.amount);
  } catch (error) {
    await db.update(checkoutPayments).set({ checkedAt: null }).where(eq(checkoutPayments.tokenHash, payment.tokenHash));
    throw error;
  }
  await db.transaction(async tx => {
    await tx.select().from(checkoutSessions).where(eq(checkoutSessions.tokenHash, payment.tokenHash)).for('update');
    const [currentPayment] = await tx.select().from(checkoutPayments).where(eq(checkoutPayments.tokenHash, payment.tokenHash)).for('update');
    const [donation] = await tx.select().from(donations).where(eq(donations.id, session.donationId!)).for('update');
    if (!donation || !currentPayment) throw new CheckoutError('Donasi tidak ditemukan.', 404);
    if (donation.statusPembayaran === 'lunas' || ['settlement', 'capture'].includes(currentPayment.status)) return;
    const paid = ['settlement', 'capture'].includes(status);
    const nextStatus = paid ? 'lunas' : status === 'expire' ? 'kedaluwarsa' : ['deny', 'cancel', 'failure'].includes(status) ? 'dibatalkan' : 'menunggu_pembayaran';
    await tx.update(checkoutPayments).set({ status }).where(eq(checkoutPayments.tokenHash, payment.tokenHash));
    await tx.select().from(donors).where(eq(donors.id, donation.donorId)).for('update');
    await tx.update(donations).set({
      statusPembayaran: nextStatus, verifiedBy: paid ? 'VeraPay (verifikasi server)' : null, verifiedAt: paid ? new Date() : null,
    }).where(eq(donations.id, donation.id));
    if (paid) {
      const all = await tx.select().from(donations).where(eq(donations.donorId, donation.donorId));
      const verified = all.filter(d => d.statusPembayaran === 'lunas');
      await tx.update(donors).set({ totalDonasiAkumulasi: verified.reduce((sum, d) => sum + d.nominalTotal, 0), frekuensiDonasi: verified.length, updatedAt: new Date() }).where(eq(donors.id, donation.donorId));
    }
  });
}
