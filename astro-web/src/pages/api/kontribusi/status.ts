import type { APIRoute } from 'astro';
import { findCheckout, publicCheckout } from '../../../lib/db/checkouts';
import { getVeraPayPayment } from '../../../lib/db/verapay-payments';
import { checkoutFailure, checkoutJson, sameOrigin } from '../../../lib/checkout-http';

export const POST: APIRoute = async ({ request }) => {
  try {
    sameOrigin(request);
    const token = request.headers.get('authorization')?.replace(/^Bearer /, '');
    const row = await findCheckout(token);
    const payment = row.session.snapshot.paymentMethod === 'verapay' ? await getVeraPayPayment(row.session.tokenHash) : null;
    return checkoutJson({ success: true, data: { ...publicCheckout(row), payment } });
  } catch (error) { return checkoutFailure(error); }
};
