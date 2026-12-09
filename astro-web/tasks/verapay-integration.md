# Integrasi VeraPay GVF

Status: kode lokal dan .env tersedia untuk ditinjau; belum deploy atau uji transaksi live.

## Alur

Satu tombol donasi membuka satu form dengan nominal tetap/custom serta metode manual/otomatis. Manual menggunakan BSI dan unggah bukti. Otomatis menyiapkan invoice VeraPay tanpa unggah bukti, kemudian memverifikasi status server. Snapshot mengunci metode, peruntukan dan nominal. Donasi baru setelah acknowledgement memakai intent baru; retry sebelum acknowledgement tetap memakai token yang sama.

Delapan variabel pengguna disimpan di .env yang diabaikan Git, permission 600. Rahasia tidak disalin ke dokumen/tracker/vault atau bundle browser. .env.production dan environment hosting belum diubah. Proses server harus dimuat ulang agar konfigurasi baru terbaca.

## Sumber kontrak

Dokumentasi publik /docs, /api/docs, /openapi.json tidak tersedia. Context7 tidak memiliki dokumentasi VeraPay yang cocok. Source lokal proyek VeraPay tidak terindeks graph sesi sehingga dibaca langsung: backend/internal/domain/models.go, backend/internal/handler/api_handler.go dan frontend/src/app/dashboard/page.tsx.

Kontrak: POST /api/v1/pay; GET /api/v1/transactions?project_id=... untuk pemulihan invoice setelah timeout; GET /api/v1/transactions/{order_id}/sync untuk konfirmasi authoritative. Endpoint publik https://verapay.digital/api/v1/status merespons engine online. Tidak membaca transaksi produksi atau membuat invoice live.

Client server mengirim API key hanya ke host HTTPS dari environment. Nomor invoice memakai prefix dan hash sesi yang stabil. Nominal diambil dari snapshot server, bukan harga dari browser. URL redirect dibatasi ke VeraPay dan host checkout Midtrans yang diizinkan.

## Webhook

Endpoint /api/webhook/v1/verapay mendukung GET health dan POST callback. Source forwarder VeraPay yang tersedia tidak mengirim signature. VERAPAY_WEBHOOK_SECRET disimpan sesuai permintaan, tetapi tidak diklaim sebagai autentikasi callback yang sudah aktif; tidak mengarang header atau HMAC.

Body callback hanya memicu pengecekan. Server mencari order lokal yang memang dibuat melalui VeraPay, memanggil sync provider dan mencocokkan order ID, nominal rupiah utuh serta IDR. Capture hanya diterima jika fraud_status=accept. Settlement/capture terkonfirmasi menjadi lunas; expire menjadi kedaluwarsa; deny/cancel/failure menjadi dibatalkan. Project yang tidak sesuai ditolak. Payload yang mengaku lunas tidak cukup untuk melunaskan donasi.

Update status dan total donatur memakai transaksi dengan row lock. Callback berulang tidak menggandakan total atau menurunkan status lunas. Debounce mencegah loop karena endpoint sync VeraPay sendiri dapat meneruskan webhook baru. Purchase mengikuti outbox/CAPI lunas yang sudah ada. Refund/chargeback memerlukan proses operasional terpisah.

Tombol Periksa status dan kembali dari tab pembayaran dapat memicu rekonsiliasi server. Saat halaman terlihat, status lokal diperiksa setiap 15 detik. Halaman pembayaran tidak memuat analytics pihak ketiga.

## Aktivasi dan rollback

1. Gunakan koneksi MySQL tujuan yang benar. .env lokal masih memiliki koneksi PostgreSQL lama; database itu tidak dimigrasikan.
2. Jalankan pnpm db:migrate-checkout. Migrasi aditif membuat checkout_sessions dan checkout_payments, tanpa menghapus donasi lama. Migrasi sudah dicoba pada MySQL lokal terisolasi.
3. Pasang environment privat pada hosting, tanpa prefix PUBLIC_. Restart/rebuild diperlukan. Pastikan mode project GVF di VeraPay sesuai sebelum uji live; mode Midtrans mengikuti konfigurasi project provider.
4. Pastikan callback URL yang terdaftar sama dengan endpoint di atas dan terjangkau HTTPS setelah deploy.
5. Modal lama menawarkan metode otomatis saat konfigurasi tersedia. Halaman checkout baru tetap mengikuti CHECKOUT_V2_ENABLED/CHECKOUT_PROGRAMS. Otomatis tidak memerlukan CHECKOUT_PROOF_KEY; manual pada alur baru tetap memerlukannya untuk enkripsi bukti.

Satu invoice tersimpan per sesi pada checkout_payments. Jika respons create hilang, pemulihan mencari order yang sama dalam 50 transaksi terbaru project; kegagalan pencarian menghasilkan pesan retry, bukan membuat ID acak lain. Jangan menghapus tabel/kunci/invoice saat rollback selama ada tagihan tertunda. Hentikan penawaran invoice baru sambil tetap melayani callback dan rekonsiliasi yang sudah ada.

## Verifikasi

- 9 unit + 7 integrasi lokal lulus; gateway dan storage dimock. Tidak ada tagihan atau pembayaran live.
- Tes mencakup invoice konkuren tunggal, callback palsu dengan status provider pending, nominal salah, callback berulang setelah lunas, fraud capture, currency mismatch, URL terlarang dan regresi manual.
- tsc/build lulus. Astro checker penuh masih terkendala TypeScript 7 bawaan.
- Browser HP pada proses baru: 2 pilihan nominal dan 2 metode dalam satu form, VeraPay dapat dipilih, tanpa overflow. Proses dev lama perlu restart untuk memuat environment baru.
- API key dan webhook secret tidak ditemukan dalam bundle browser.
- Autentikasi API key live, callback publik, channel pembayaran merchant dan CAPI produksi belum diuji. Periksa semuanya sebelum mengarahkan iklan aktif ke pembayaran otomatis.
