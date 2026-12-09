import type { APIRoute } from 'astro';
import { checkoutFailure, checkoutJson, limitedBody, limitCheckoutRequests } from '../../../../lib/checkout-http';
import { CheckoutError } from '../../../../lib/checkout';
import { synchronizeVeraPayPayment } from '../../../../lib/db/verapay-payments';
import { dispatchPendingMetaDonation } from '../../../../lib/meta-donations';
import { veraPayConfig } from '../../../../lib/verapay';

export const GET: APIRoute = () => checkoutJson({ status: 'ok', service: 'GVF VeraPay callback' });
export const POST: APIRoute = async ({ request, clientAddress }) => {
  try {
    limitCheckoutRequests(`verapay:${clientAddress}`, 300);
    let body;
    try { body = JSON.parse(new TextDecoder().decode(await limitedBody(request, 32768))); }
    catch (error) { if (error instanceof CheckoutError) throw error; throw new CheckoutError('Payload callback tidak valid.'); }
    if (!body || typeof body.order_id !== 'string' || body.order_id.length > 80) throw new CheckoutError('Nomor tagihan tidak valid.');
    if (body.project_id !== undefined && String(body.project_id) !== veraPayConfig().project) throw new CheckoutError('Proyek callback tidak sesuai.', 403);
    // VeraPay's current forwarder sends unsigned notifications. The body is only a hint:
    // payment is confirmed against the provider's server status, never this payload.
    await synchronizeVeraPayPayment(body.order_id);
    await dispatchPendingMetaDonation();
    return checkoutJson({ success: true });
  } catch (error) { return checkoutFailure(error); }
};
