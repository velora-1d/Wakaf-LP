const pendingTokens = new Map<string, string>();
export async function startCheckout(payload: Record<string, unknown>) {
  const fingerprint = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(payload))))].map(v => v.toString(16).padStart(2, '0')).join('');
  const key = `gvf-checkout-pending:${fingerprint}`;
  let token: string | null = pendingTokens.get(key) || null;
  try { token = localStorage.getItem(key) || token; } catch { /* The private payment URL works without storage. */ }
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    token = [...crypto.getRandomValues(new Uint8Array(32))].map(v => v.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(key, token); } catch { /* Optional retry persistence. */ }
  }
  pendingTokens.set(key, token);
  let attribution: Record<string, string> = {};
  try { attribution = JSON.parse(sessionStorage.getItem('gvf-checkout-attribution') || '{}'); } catch { /* Optional attribution. */ }
  const url = new URL(location.href);
  for (const name of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid']) {
    const value = url.searchParams.get(name); if (value) attribution[name] = value.slice(0, 255);
  }
  for (const name of ['_fbp', '_fbc']) {
    const cookie = document.cookie.split('; ').find(c => c.startsWith(name + '='));
    if (cookie) attribution[name.slice(1)] = decodeURIComponent(cookie.slice(name.length + 1));
  }
  if (!attribution.fbc && attribution.fbclid) attribution.fbc = `fb.1.${Date.now()}.${attribution.fbclid}`;
  const response = await fetch('/api/kontribusi/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, token, attribution }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Gagal membuat instruksi pembayaran.');
  try { localStorage.setItem('gvf-checkout-last', token); } catch { /* Optional resume shortcut. */ }
  // Keep the retry token until acknowledgement; a later donation is a new intent.
  pendingTokens.delete(key);
  try { localStorage.removeItem(key); } catch { /* Optional retry cleanup. */ }
  return { token, data: result.data };
}
