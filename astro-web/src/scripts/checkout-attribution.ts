export {};
try {
  const params = new URL(location.href).searchParams;
  const keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'];
  const hasCampaign = keys.some(key => params.has(key));
  if (hasCampaign) {
    const attribution: Record<string, string> = {};
    for (const key of keys) {
      const value = params.get(key); if (value) attribution[key] = value.slice(0, 255);
    }
    sessionStorage.setItem('gvf-checkout-attribution', JSON.stringify(attribution));
  }
} catch { /* Attribution is optional when browser storage is unavailable. */ }
