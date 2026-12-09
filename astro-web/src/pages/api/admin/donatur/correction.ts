import type { APIRoute } from 'astro';
import { verifySessionToken } from '../../../../lib/auth';
import { correctCheckoutProof } from '../../../../lib/db/checkouts';
import { CheckoutError } from '../../../../lib/checkout';
import { checkoutFailure, checkoutJson, sameOrigin } from '../../../../lib/checkout-http';

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    sameOrigin(request);
    const cookie = cookies.get('gvf_admin_session')?.value;
    const user = cookie ? verifySessionToken(cookie) : null;
    if (!user || (user.role !== 'superadmin' && !user.permissions?.includes('donatur'))) throw new CheckoutError('Sesi tidak diizinkan.', 403);
    const { donationId, reason } = await request.json();
    if (!Number.isSafeInteger(donationId) || typeof reason !== 'string') throw new CheckoutError('Data perbaikan bukti tidak valid.');
    await correctCheckoutProof(donationId, reason);
    return checkoutJson({ success: true });
  } catch (error) { return checkoutFailure(error); }
};
