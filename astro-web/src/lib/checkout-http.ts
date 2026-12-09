import { CheckoutError } from './checkout';

export function checkoutJson(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: {
    'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  } });
}
export function sameOrigin(request: Request) {
  // Browsers attest the public origin even when the adapter normalizes the internal hostname.
  if (request.headers.get('sec-fetch-site') === 'same-origin') return;
  if (request.headers.get('origin') !== new URL(request.url).origin) throw new CheckoutError('Permintaan tidak diizinkan.', 403);
}
export function checkoutFailure(error: unknown) {
  if (error instanceof CheckoutError) return checkoutJson({ error: error.message }, error.status);
  console.error('[checkout] Request failed', error instanceof Error ? error.name : 'UnknownError');
  return checkoutJson({ error: 'Layanan pembayaran belum tersedia. Silakan coba lagi atau hubungi layanan donatur.' }, 503);
}

const requests = new Map<string, { count: number; until: number }>();
export function limitCheckoutRequests(address: string, limit = 30) {
  const now = Date.now();
  const previous = requests.get(address);
  if (previous && previous.until > now) {
    if (previous.count >= limit) throw new CheckoutError('Terlalu banyak percobaan. Silakan tunggu satu menit.', 429);
    previous.count++;
  } else {
    if (requests.size >= 5000) {
      for (const [key, value] of requests) if (value.until <= now) requests.delete(key);
      if (requests.size >= 5000) requests.delete(requests.keys().next().value!);
    }
    requests.set(address, { count: 1, until: now + 60000 });
  }
}

export async function limitedBody(request: Request, limit: number): Promise<Uint8Array> {
  if (Number(request.headers.get('content-length')) > limit) throw new CheckoutError('Ukuran data melebihi batas.', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new CheckoutError('Data belum diisi.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new CheckoutError('Ukuran data melebihi batas.', 413); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}
