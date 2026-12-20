import type { CheckoutSnapshot } from '../lib/checkout';

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
let token = location.hash.slice(1);
try { token ||= localStorage.getItem('gvf-checkout-last') || ''; } catch { /* A private payment URL can be used without storage. */ }
const error = element('payment-error');
const message = element('payment-message');
const proofForm = element<HTMLFormElement>('payment-proof');
let current: { code: string; status: string; snapshot: CheckoutSnapshot; hasProof: boolean; correctionReason: string | null; payment?: { redirectUrl: string | null } | null };
const showError = (text: string) => { error.textContent = text; error.hidden = false; };
async function api(path: string, body?: BodyInit) {
  const response = await fetch(`/api/kontribusi/${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Permintaan belum berhasil. Coba lagi.');
  return result;
}
function render() {
  const s = current.snapshot;
  const automatic = s.paymentMethod === 'verapay';
  const statuses: Record<string, string> = {
    menunggu_pembayaran: 'Instruksi siap. Lakukan transfer sesuai nominal, lalu unggah bukti di bawah.',
    menunggu_verifikasi: 'Bukti diterima, menunggu verifikasi. Anda tidak perlu mengirim bukti ulang ke WhatsApp.',
    perlu_perbaikan: `Bukti perlu diperbaiki: ${current.correctionReason || 'Silakan hubungi layanan donatur.'}`,
    lunas: 'Donasi Anda telah terverifikasi lunas. Terima kasih atas amanah yang diberikan.',
    dibatalkan: 'Transaksi ini dibatalkan. Jika Anda sudah transfer, hubungi layanan donatur untuk pencocokan pembayaran.',
    kedaluwarsa: 'Tagihan pembayaran telah kedaluwarsa. Buat donasi baru atau hubungi layanan donatur jika sudah membayar.',
  };
  message.textContent = statuses[current.status] || 'Hubungi layanan donatur untuk informasi status transaksi.';
  if (automatic && current.status === 'menunggu_pembayaran') message.textContent = 'Tagihan pembayaran otomatis siap. Pilih Lanjutkan Pembayaran Otomatis; status diperbarui otomatis.';
  element('payment-heading').textContent = current.status === 'lunas' ? 'Donasi terverifikasi' : current.hasProof && current.status !== 'perlu_perbaikan' ? 'Status donasi' : 'Instruksi pembayaran';
  for (const [id, text] of Object.entries({
    'payment-code': current.code, 'payment-program': s.programTitle, 'payment-purpose': s.purpose,
    'payment-mode': s.mode === 'custom' ? 'Nominal lainnya' : `Paket tetap × ${s.quantity}`,
    'payment-amount': `Rp ${new Intl.NumberFormat('id-ID').format(s.amount)}`,
    'payment-bank-name': `${s.bank.bankName} · Kode bank ${s.bank.code}`,
    'payment-account': s.bank.accountNumber, 'payment-owner': `a.n. ${s.bank.accountHolder}`,
  })) element(id).textContent = text;
  element('payment-details').hidden = false;
  element('payment-bank').hidden = automatic || current.status !== 'menunggu_pembayaran';
  proofForm.hidden = automatic || !['menunggu_pembayaran', 'perlu_perbaikan'].includes(current.status);
  element('payment-preferences').hidden = !['menunggu_verifikasi', 'perlu_perbaikan'].includes(current.status) && !(automatic && current.status === 'lunas');
  element('payment-automatic').hidden = !automatic || current.status !== 'menunggu_pembayaran';
  const paymentLink = element<HTMLAnchorElement>('payment-automatic-link');
  if (automatic && current.payment?.redirectUrl) { paymentLink.href = current.payment.redirectUrl; paymentLink.hidden = false; }
  else paymentLink.hidden = true;
  element('payment-refresh').hidden = false;
}
async function load() {
  error.hidden = true; element('payment-retry').hidden = true;
  try {
    if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('Buka tautan pembayaran pribadi yang diberikan saat membuat transaksi.');
    current = (await api('status')).data; render();
  } catch (err) {
    message.textContent = 'Instruksi pembayaran belum dapat dimuat.';
    showError(err instanceof Error ? err.message : 'Tidak dapat terhubung.');
    element('payment-retry').hidden = false;
  }
}
async function refreshAutomatic() {
  if (current?.snapshot.paymentMethod === 'verapay' && current.status === 'menunggu_pembayaran') {
    try { await api('verapay-refresh'); } catch (err) { showError(err instanceof Error ? err.message : 'Status pembayaran belum dapat diperiksa.'); return; }
  }
  await load();
}
element('payment-refresh').addEventListener('click', refreshAutomatic);
element('payment-retry').addEventListener('click', load);
document.addEventListener('visibilitychange', () => { if (!document.hidden && current) void refreshAutomatic(); });
setInterval(() => { if (!document.hidden && current?.snapshot.paymentMethod === 'verapay' && current.status === 'menunggu_pembayaran') void load(); }, 15000);
async function copy(text: string, button: HTMLElement) {
  try { await navigator.clipboard.writeText(text); button.textContent = 'Tersalin'; }
  catch { showError('Browser tidak mengizinkan salin otomatis. Anda dapat menyalin teks secara manual.'); }
}
element('payment-copy').addEventListener('click', () => copy(current.snapshot.bank.accountNumber, element('payment-copy')));
element('payment-link').addEventListener('click', () => copy(`${location.origin}/kontribusi/pembayaran#${token}`, element('payment-link')));
proofForm.addEventListener('submit', async event => {
  event.preventDefault(); error.hidden = true;
  const file = element<HTMLInputElement>('payment-file').files?.[0];
  if (!file || file.size === 0 || file.size > 15 * 1024 * 1024) { showError('Pilih bukti transfer maksimal 15MB.'); return; }
  const button = element<HTMLButtonElement>('payment-upload'); button.disabled = true; button.textContent = 'Mengunggah bukti…';
  try {
    current = (await api('proof', new FormData(proofForm))).data;
    render(); element('payment-heading').scrollIntoView({ block: 'start' });
  } catch (err) { showError(err instanceof Error ? err.message : 'Unggahan belum berhasil. Silakan coba lagi.'); }
  finally { button.disabled = false; button.textContent = 'Kirim bukti transfer'; }
});
element<HTMLFormElement>('payment-preferences').addEventListener('submit', async event => {
  event.preventDefault();
  const target = element('payment-prayer-status');
  const button = element('payment-preferences').querySelector<HTMLButtonElement>('button')!;
  button.disabled = true;
  try {
    await api('preferences', JSON.stringify({ prayer: element<HTMLTextAreaElement>('payment-prayer').value, publicName: element<HTMLInputElement>('payment-public-name').value }));
    target.textContent = 'Doa tersimpan.';
  } catch (err) { target.textContent = err instanceof Error ? err.message : 'Doa belum tersimpan.'; }
  finally { button.disabled = false; }
});
void load();
