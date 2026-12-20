# Plan Penyederhanaan Flow Donasi & Kesiapan Iklan (GVF)

> Dokumen rencana kerja teknis untuk menyederhanakan alur donasi dari iklan (Meta Ads / Google Ads) ke pembayaran, menjaga konsistensi UI hijau zamrud, dan menyiapkan integrasi 2 program baru.

---

## 1. Kondisi Saat Ini (Hasil Audit)

Alur saat ini masih terlalu panjang untuk trafik HP dari iklan dingin (*cold traffic*):

```text
Iklan -> /program -> /program/pembangunan-masjid -> /kontribusi/infaq#paket-pilihan -> /kontribusi/checkout -> /kontribusi/pembayaran
```

Temuan utama:
1. **5–6 klik sampai bayar** — berisiko menurunkan konversi secara signifikan di mobile.
2. **Tombol `Donasi Sekarang` di sidebar terputus:** pengguna sudah memilih nominal cepat (`Rp 50.000` – `Rp 1.000.000`) atau nominal bebas, tetapi klik masih mengarah ke `#paket-pilihan` (tidak langsung ke `/kontribusi/checkout` membawa nominal).
3. **`checkout.astro` belum membaca query `?nominal=`** — saat ini baru membaca `?program=` dan `?paket=`.
4. **2 program baru belum punya halaman detail `/program/...` dan paket DB resmi:**
   - *Sedekah Jariyah Air Bersih: Wujudkan Sumur Bor & Menara Air Pesantren*
   - *Satu Tiang, Seribu Cahaya: Wujudkan Listrik Stabil untuk Asrama dan Masjid Santri*

---

## 2. Target Flow Baru (2–3 Klik)

```text
Iklan (URL langsung ke program spesifik + UTM)
  -> /program/[slug] atau /kontribusi/[slug] (pilih nominal di layar pertama)
  -> /kontribusi/checkout?program=[slug]&nominal=[angka] (nama, WA, metode bayar)
  -> /kontribusi/pembayaran
```

---

## 3. Tahapan Pengerjaan

### Fase 1 — Sambungkan Sidebar Langsung ke Checkout (Prioritas Tinggi)
- **File:** `astro-web/src/pages/kontribusi/checkout.astro`
  - Tambahkan pembacaan query parameter `?nominal=` (validasi angka bulat minimal `10000`).
  - Jika `?nominal=` valid, otomatis pilih radio `mode="custom"`, tampilkan `#checkout-amount-field`, dan isi nilai `#checkout-amount`.
  - Pertahankan kompatibilitas penuh dengan `?program=` dan `?paket=` yang sudah ada.
- **File:** `astro-web/src/layouts/ProgramLayout.astro` & `astro-web/src/pages/program/pembangunan-masjid.astro`
  - Perbarui tombol **Donasi Sekarang** di `.prog-donate-card` agar URL-nya dinamis mengikuti nominal yang dipilih user:
    - `/kontribusi/checkout?program=${program.slug}&nominal=${amount}`
    - (Untuk `pembangunan-masjid`: `/kontribusi/checkout?program=infaq&nominal=${amount}`)
  - Pertahankan link sekunder untuk melihat `#paket-pilihan` bagi user yang ingin memilih katalog material/paket tertentu.

### Fase 2 — Optimasi Above-the-Fold Mobile untuk Trafik Iklan
- **File:** `astro-web/src/styles/program/program-pages.css`
  - Pastikan pada layar HP (≤ 640px), judul program, progres/ringkasan, nominal cepat, dan tombol **Donasi Sekarang** dapat dijangkau cepat tanpa terlalu banyak scroll.
  - Pertahankan standar WCAG 2.2 AA (`:focus-visible`, target sentuh minimal `44px`, kontras tinggi, `tabular-nums`).
- **Aksesibilitas minor:**
  - Tambahkan `role="tabpanel"` pada panel konten tab di `/program/pembangunan-masjid` dan `ProgramLayout.astro` (temuan dari verifikasi browser).

### Fase 3 — Tracking & Validasi URL Iklan
- Pastikan parameter `utm_*` tetap terbawa saat perpindahan dari landing page program ke `/kontribusi/checkout`.
- Verifikasi alur event Meta Pixel / CAPI:
  - `ViewContent` di halaman `/program/*` dan `/kontribusi/*`
  - `InitiateCheckout` di `/kontribusi/checkout`
  - `Purchase` saat pembayaran terverifikasi
- Tetapkan URL tujuan iklan per kampanye (hindari mengarahkan iklan langsung ke `/` atau hub `/program`):
  - Kampanye Masjid → `/program/pembangunan-masjid`
  - Kampanye GOTA SSM / Sedekah Santri → `/kontribusi/sedekah`
  - Kampanye Zakat → `/kontribusi/zakat`
  - Kampanye Wakaf → `/kontribusi/wakaf`

### Fase 4 — Kesiapan 2 Program Baru (Menunggu Data Tim)
- Setelah foto resmi, estimasi RAB, dan paket nominal diterima:
  1. Buat halaman detail `/program/air-bersih` dan `/program/listrik-stabil` (menggunakan template 2 kolom yang sama dengan `/program/pembangunan-masjid`).
  2. Tambahkan entri `pages` dan `page_sections` di database agar dapat dikelola lewat Admin CMS.
  3. Hubungkan target dana, progress bar, dan paket kontribusi ke `/kontribusi/checkout`.

---

## 4. Rencana Verifikasi & QA

- [ ] Uji URL `/kontribusi/checkout?program=sedekah&nominal=250000` mengisi mode custom dan nominal `250000` otomatis.
- [ ] Uji URL `/kontribusi/checkout?program=infaq&paket=...` tetap berjalan normal tanpa regresi.
- [ ] Uji klik nominal cepat + **Donasi Sekarang** di `/program/pembangunan-masjid` dan seluruh `/kontribusi/*` melalui browser subagent.
- [ ] Uji tampilan mobile (≤ 640px) tidak ada overflow horizontal.
- [ ] Jalankan `pnpm build:web` lulus tanpa error.
- [ ] Audit `pages.ts` (`normalizeSection`) berjalan aman terhadap MariaDB Hostinger (`longtext`) dan MySQL 8.0 lokal (`JSON`) sebelum deploy.

---

## 5. Catatan Deploy & Keamanan
- Jangan melakukan `git push` tanpa perintah eksplisit.
- Jangan menulis langsung ke database produksi Hostinger saat pengembangan lokal; gunakan database lokal `gvf` yang sudah disinkronkan.
- Pastikan build produksi lokal diuji terlebih dahulu sebelum diunggah ke Hostinger.
