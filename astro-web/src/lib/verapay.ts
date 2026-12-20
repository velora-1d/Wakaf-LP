import { CheckoutError } from './checkout';

const buildEnv: Record<string, string | undefined> = {
  VERAPAY_API_URL: import.meta.env?.VERAPAY_API_URL,
  VERAPAY_PROJECT_ID: import.meta.env?.VERAPAY_PROJECT_ID,
  VERAPAY_API_KEY: import.meta.env?.VERAPAY_API_KEY,
  VERAPAY_PREFIX: import.meta.env?.VERAPAY_PREFIX,
};
const setting = (key: string) => process.env[key] || buildEnv[key];

export function veraPayConfigured() {
  return ['VERAPAY_API_URL', 'VERAPAY_PROJECT_ID', 'VERAPAY_API_KEY', 'VERAPAY_PREFIX'].every(key => Boolean(setting(key)));
}
export function veraPayConfig() {
  if (!veraPayConfigured()) throw new CheckoutError('Pembayaran otomatis belum tersedia.', 503);
  const base = new URL(setting('VERAPAY_API_URL')!);
  if (base.protocol !== 'https:' || base.username || base.password) throw new CheckoutError('Konfigurasi pembayaran otomatis tidak valid.', 503);
  const prefix = setting('VERAPAY_PREFIX')!;
  if (!/^[A-Za-z0-9-]{1,20}$/.test(prefix)) throw new CheckoutError('Prefix pembayaran tidak valid.', 503);
  return { api: base.href.replace(/\/$/, '') + '/api/v1', key: setting('VERAPAY_API_KEY')!, project: setting('VERAPAY_PROJECT_ID')!, prefix };
}
export async function veraPayRequest(path: string, body?: unknown): Promise<any> {
  const config = veraPayConfig();
  let response: Response;
  try {
    response = await fetch(config.api + path, {
      method: body === undefined ? 'GET' : 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-API-Key': config.key },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch { throw new CheckoutError('Pembayaran otomatis belum dapat dihubungi. Silakan coba lagi; jangan membayar dua kali.', 502); }
  if (!response.ok) {
    let providerError = '';
    try {
      const errBody = await response.json();
      providerError = String(errBody?.error || errBody?.message || '').slice(0, 200);
    } catch { /* ignore non-JSON body */ }
    console.error(`[verapay] ${body === undefined ? 'GET' : 'POST'} ${path} failed: HTTP ${response.status}${providerError ? ` — ${providerError}` : ''}`);
    if (response.status === 401) throw new CheckoutError('Autentikasi pembayaran otomatis ditolak. Silakan hubungi layanan donatur.', 502);
    if (response.status === 403) throw new CheckoutError('Layanan pembayaran otomatis sedang tidak aktif atau tidak sesuai. Silakan hubungi layanan donatur.', 502);
    throw new CheckoutError('Tagihan pembayaran otomatis belum berhasil disiapkan. Silakan coba lagi.', 502);
  }
  try { return await response.json(); } catch { throw new CheckoutError('Respons pembayaran otomatis tidak valid.', 502); }
}
export function paymentUrl(value: unknown): string {
  if (typeof value !== 'string') throw new CheckoutError('Tautan pembayaran belum tersedia.', 502);
  let url: URL;
  try { url = new URL(value); } catch { throw new CheckoutError('Tautan pembayaran tidak valid.', 502); }
  const host = new URL(setting('VERAPAY_API_URL') || 'https://verapay.digital').hostname;
  if (url.protocol !== 'https:' || url.username || url.password || ![host, 'app.midtrans.com', 'app.sandbox.midtrans.com'].includes(url.hostname)) throw new CheckoutError('Alamat pembayaran tidak diizinkan.', 502);
  return url.href;
}
export function verifiedPaymentStatus(result: any, orderId: string, amount: number): string {
  const raw = result?.raw_response;
  if (result?.order_id !== orderId || raw?.order_id !== orderId || raw?.currency !== 'IDR' || !/^\d+(?:\.0{1,2})?$/.test(String(raw?.gross_amount)) || Number(raw.gross_amount) !== amount) {
    throw new CheckoutError('Data pembayaran otomatis tidak sesuai dengan tagihan.', 502);
  }
  const status = String(raw.transaction_status || '');
  if (result.transaction_status !== status) throw new CheckoutError('Status pembayaran belum konsisten.', 502);
  if (status === 'capture' && raw.fraud_status !== 'accept') return 'pending';
  return status;
}
