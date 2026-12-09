import type { APIRoute } from 'astro';
import { createCheckout } from '../../../lib/db/checkouts';
import { CheckoutError, proofKey } from '../../../lib/checkout';
import { prepareVeraPayPayment } from '../../../lib/db/verapay-payments';
import { checkoutFailure, checkoutJson, sameOrigin, limitedBody, limitCheckoutRequests } from '../../../lib/checkout-http';

export const POST: APIRoute = async ({ request, clientAddress }) => {
  try {
    sameOrigin(request);
    limitCheckoutRequests(clientAddress);
    const text = new TextDecoder().decode(await limitedBody(request, 8192));
    if (text.length > 8192) throw new CheckoutError('Data formulir terlalu panjang.', 413);
    let input;
    try { input = JSON.parse(text); } catch { throw new CheckoutError('Data formulir tidak valid.'); }
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new CheckoutError('Data formulir tidak valid.');
    if (input.paymentMethod !== 'verapay') proofKey();
    const source = new URL(`/kontribusi/${String(input.program || '')}`, 'https://globalvillagefund.org');
    const data = await createCheckout(input, request.headers.get('user-agent'), source.href);
    const payment = input.paymentMethod === 'verapay' ? await prepareVeraPayPayment(input.token) : null;
    return checkoutJson({ success: true, data: { ...data, payment } }, 201);
  } catch (error) { return checkoutFailure(error); }
};
