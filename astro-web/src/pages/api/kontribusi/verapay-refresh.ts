import type { APIRoute } from 'astro';
import { findCheckout } from '../../../lib/db/checkouts';
import { getVeraPayPayment, synchronizeVeraPayPayment } from '../../../lib/db/verapay-payments';
import { CheckoutError } from '../../../lib/checkout';
import { checkoutFailure, checkoutJson, sameOrigin, limitCheckoutRequests } from '../../../lib/checkout-http';
import { dispatchPendingMetaDonation } from '../../../lib/meta-donations';

export const POST: APIRoute = async ({ request, clientAddress }) => {
  try {
    sameOrigin(request); limitCheckoutRequests(clientAddress);
    const row = await findCheckout(request.headers.get('authorization')?.replace(/^Bearer /, ''));
    const payment = await getVeraPayPayment(row.session.tokenHash);
    if (!payment) throw new CheckoutError('Tagihan otomatis tidak ditemukan.', 404);
    await synchronizeVeraPayPayment(payment.orderId);
    await dispatchPendingMetaDonation();
    return checkoutJson({ success: true });
  } catch (error) { return checkoutFailure(error); }
};
