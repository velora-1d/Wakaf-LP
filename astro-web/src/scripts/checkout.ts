import { startCheckout } from './start-checkout';
const form = document.querySelector<HTMLFormElement>('#checkout-form');
if (form) {
  const select = form.querySelector<HTMLSelectElement>('#checkout-package')!;
  const amount = form.querySelector<HTMLInputElement>('#checkout-amount')!;
  const quantity = form.querySelector<HTMLInputElement>('#checkout-quantity')!;
  const error = form.querySelector<HTMLElement>('#checkout-error')!;
  const submit = form.querySelector<HTMLButtonElement>('#checkout-submit')!;
  const program = form.dataset.program!;
  const tujuan = form.dataset.tujuan || '';
  const track = (event: string, standard: boolean, properties: Record<string, unknown> = {}) => {
    const fbq = (window as unknown as { fbq?: (...args: unknown[]) => void }).fbq;
    fbq?.(standard ? 'track' : 'trackCustom', event, { content_ids: [program], content_type: 'product', currency: 'IDR', ...properties });
  };
  track('InitiateCheckout', true);
  const draftKey = `gvf-checkout-draft:${program}`;
  const getMode = () => form.querySelector<HTMLInputElement>('input[name="mode"]:checked')!.value;
  const storage = {
    get(key: string) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* Payment URL remains usable without storage. */ } },
  };
  const displayTotal = () => {
    const price = Number(select.selectedOptions[0]?.dataset.price) || 0;
    const fixedRadio = form.querySelector<HTMLInputElement>('input[value="package"]')!;
    fixedRadio.disabled = price <= 0;
    if (price <= 0) form.querySelector<HTMLInputElement>('input[value="custom"]')!.checked = true;
    const custom = getMode() === 'custom';
    form.querySelector<HTMLElement>('#checkout-quantity-field')!.hidden = custom;
    form.querySelector<HTMLElement>('#checkout-amount-field')!.hidden = !custom;
    amount.required = custom; amount.disabled = !custom;
    quantity.required = !custom; quantity.disabled = custom;
    const total = custom ? Number(amount.value) : price * Number(quantity.value);
    form.querySelector<HTMLElement>('#checkout-total')!.textContent = 'Rp ' + new Intl.NumberFormat('id-ID').format(Number.isFinite(total) ? total : 0);
  };
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
    if (draft && Date.now() - draft.savedAt < 86400000) {
      for (const [key, value] of Object.entries(draft.fields || {})) {
        const field = form.elements.namedItem(key);
        if (field instanceof RadioNodeList) field.value = String(value);
        else if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) field.value = String(value);
      }
    }
  } catch { /* Start with the visible defaults if storage is unavailable. */ }
  const url = new URL(location.href);
  if (url.searchParams.has('paket') && [...select.options].some(p => p.value === url.searchParams.get('paket'))) select.value = url.searchParams.get('paket')!;
  const nominalParam = (url.searchParams.get('nominal') || '').trim();
  if (/^\d+$/.test(nominalParam) && Number(nominalParam) >= 10000) {
    form.querySelector<HTMLInputElement>('input[value="custom"]')!.checked = true;
    amount.value = nominalParam;
  } else if (url.searchParams.get('mode') === 'custom') {
    form.querySelector<HTMLInputElement>('input[value="custom"]')!.checked = true;
  }
  displayTotal();
  form.addEventListener('input', () => {
    displayTotal();
    try {
      const fields = Object.fromEntries(new FormData(form).entries());
      sessionStorage.setItem(draftKey, JSON.stringify({ savedAt: Date.now(), fields }));
    } catch { /* Browser autofill still works without session storage. */ }
  });
  form.addEventListener('change', displayTotal);
  const last = storage.get('gvf-checkout-last');
  if (last && /^[a-f0-9]{64}$/.test(last)) {
    const resume = document.querySelector<HTMLAnchorElement>('#checkout-resume')!;
    resume.href = `/kontribusi/pembayaran#${last}`; resume.hidden = false;
  }
  form.addEventListener('submit', async event => {
    event.preventDefault(); error.hidden = true;
    if (!form.reportValidity()) return;
    submit.disabled = true; submit.textContent = 'Menyiapkan instruksi…';
    try {
      const payload = { ...Object.fromEntries(new FormData(form).entries()), program, ...(tujuan ? { tujuan } : {}) };
      const { token, data } = await startCheckout(payload);
      if (!storage.get(`gvf-checkout-tracked:${token}`)) {
        track('PaymentInstructionsCreated', false, { value: data.snapshot.amount });
        storage.set(`gvf-checkout-tracked:${token}`, '1');
      }
      storage.set('gvf-checkout-last', token);
      try { sessionStorage.removeItem(draftKey); } catch { /* Optional draft cleanup. */ }
      location.assign(`/kontribusi/pembayaran#${token}`);
    } catch (err) {
      error.textContent = err instanceof Error ? err.message : 'Jaringan terputus. Silakan coba lagi.';
      error.hidden = false; error.scrollIntoView({ block: 'nearest' });
      submit.disabled = false; submit.textContent = 'Buat instruksi pembayaran';
    }
  });
}
