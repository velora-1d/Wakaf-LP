import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { findCheckout } from '../../../lib/db/checkouts';
import { db } from '../../../lib/db/client';
import { donations } from '../../../lib/db/schema';
import { CheckoutError } from '../../../lib/checkout';
import { checkoutFailure, checkoutJson, sameOrigin, limitedBody } from '../../../lib/checkout-http';

export const POST: APIRoute = async ({ request }) => {
  try {
    sameOrigin(request);
    const row = await findCheckout(request.headers.get('authorization')?.replace(/^Bearer /, ''));
    if (!['menunggu_verifikasi', 'perlu_perbaikan'].includes(row.donation.statusPembayaran) && !(row.session.snapshot.paymentMethod === 'verapay' && row.donation.statusPembayaran === 'lunas')) throw new CheckoutError('Preferensi dapat disimpan setelah bukti diterima atau pembayaran otomatis terkonfirmasi.', 409);
    const { prayer, publicName } = JSON.parse(new TextDecoder().decode(await limitedBody(request, 8192)));
    if (typeof prayer !== 'string' || prayer.length > 1000) throw new CheckoutError('Doa maksimal 1.000 karakter.');
    if (typeof publicName !== 'string' || publicName.length > 150) throw new CheckoutError('Nama tampilan maksimal 150 karakter.');
    // Donor profiles may be shared by older donations; never modify their public names here.
    await db.update(donations).set({ doaDonatur: prayer.trim() || null, atasNamaNiat: publicName.trim() || null }).where(and(eq(donations.id, row.donation.id), eq(donations.statusPembayaran, row.donation.statusPembayaran)));
    return checkoutJson({ success: true });
  } catch (error) { return checkoutFailure(error); }
};
