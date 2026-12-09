export {};
document.addEventListener('click', async event => {
  const button = (event.target as Element)?.closest<HTMLButtonElement>('[data-checkout-correction]');
  if (!button) return;
  const reason = window.prompt('Alasan bukti perlu diperbaiki (akan ditampilkan kepada donatur):');
  if (!reason?.trim()) return;
  button.disabled = true;
  try {
    const response = await fetch('/api/admin/donatur/correction', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ donationId: Number(button.dataset.checkoutCorrection), reason }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Gagal meminta perbaikan bukti.');
    location.reload();
  } catch (error) { window.alert(error instanceof Error ? error.message : 'Permintaan gagal.'); button.disabled = false; }
});
