import type { APIRoute } from 'astro';
import { randomBytes } from 'node:crypto';
import { minioClient } from '../../../lib/storage';
import { CheckoutError, encryptProof, proofKey, proofMime, requireToken } from '../../../lib/checkout';
import { checkoutFailure, checkoutJson, sameOrigin, limitedBody, limitCheckoutRequests } from '../../../lib/checkout-http';
import { findCheckout, saveCheckoutProof } from '../../../lib/db/checkouts';

export const POST: APIRoute = async ({ request, clientAddress }) => {
  try {
    sameOrigin(request);
    limitCheckoutRequests(clientAddress);
    const token = requireToken(request.headers.get('authorization')?.replace(/^Bearer /, ''));
    await findCheckout(token);
    const limit = 15 * 1024 * 1024;
    const bytesForm = await limitedBody(request, limit + 16384);
    const form = await new Response(new Uint8Array(bytesForm), { headers: { 'Content-Type': request.headers.get('content-type') || '' } }).formData();
    const file = form.get('bukti');
    if (!(file instanceof File) || file.size === 0 || file.size > limit) throw new CheckoutError('Pilih bukti transfer maksimal 15MB.');
    const bytes = Buffer.from(await file.arrayBuffer());
    const mime = proofMime(bytes);
    if (!mime || mime !== file.type) throw new CheckoutError('Bukti harus berupa JPG, PNG, WEBP, atau PDF yang valid.');
    const key = proofKey();
    const data = await saveCheckoutProof(token, async () => {
      const objectKey = `donasi-private/${randomBytes(24).toString('hex')}.bin`;
      const ciphertext = encryptProof(bytes, key);
      await minioClient.putObject(process.env.MINIO_BUCKET || 'gvf-website', objectKey, ciphertext, ciphertext.length, { 'Content-Type': 'application/octet-stream' });
      return { key: objectKey, mime };
    });
    return checkoutJson({ success: true, data });
  } catch (error) { return checkoutFailure(error); }
};
