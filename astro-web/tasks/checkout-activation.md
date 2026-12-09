# Aktivasi checkout GVF

Perluasan terbaru: pengguna telah memilih VeraPay untuk metode otomatis. Lihat [verapay-integration.md](verapay-integration.md) untuk kontrak, migrasi dan batas verifikasi. Catatan gateway ditunda di bawah adalah baseline tahap manual sebelumnya.

## Hasil implementasi lokal

- Paket dan harga tetap tetap mengikuti CMS, dengan fallback konfigurasi program lama.
- Satu tombol donasi per kartu membuka satu form dengan dua pilihan nominal tetap/custom di dalamnya; tidak ada tombol custom terpisah pada kartu. Minimum Rp10.000 mengikuti input nominal bebas sebelumnya. Pilihan berbasis persentase Zakat meminta nominal yang telah dihitung, bukan mengubah persentase menjadi harga rupiah.
- Pembuatan instruksi menyimpan donasi menunggu pembayaran sebelum bukti diunggah. Token acak 256-bit hanya dibawa di fragment tautan pembayaran, bukan query, dan disimpan sebagai hash di database.
- Harga paket divalidasi server. Snapshot menyimpan nominal, mode, peruntukan dan rekening. Retry bersamaan menghasilkan satu transaksi.
- Rekening BSI 7142263763 untuk keempat program mengikuti konfirmasi pengguna pada sesi ini. Rekening pada data narasi program tidak diubah oleh pekerjaan ini.
- Bukti diunggah sekali, dienkripsi AES-256-GCM sebelum masuk object storage, dan dibaca melalui endpoint admin berizin. PDF terbuka pada tab terpisah. Halaman pembayaran tidak memuat analytics pihak ketiga.
- Doa dan nama publik opsional setelah bukti diterima. Nama publik diterapkan per transaksi baru, bukan menimpa profil donatur lama. Field atas_nama_niat pada transaksi dengan prefix GVF-C- menyimpan pilihan nama publik ini; serializer publik tidak mengulangnya sebagai niat.
- Admin dapat meminta perbaikan bukti dengan alasan. Transaksi tetap sama saat bukti diperbaiki. Status belum bayar/perbaikan tampil di daftar admin; hanya lunas masuk total publik.
- UTM dan identifier Meta disimpan bersama sesi. InitiateCheckout dan PaymentInstructionsCreated hanya dikirim pada domain produksi yang ditetapkan. Bukti diterima tercatat dari status/berkas pada database; tidak mengirim Pixel dari halaman pembayaran bertoken. Purchase memakai jalur CAPI lunas yang sudah ada, tanpa menambah event Purchase browser.

## Konfigurasi dan migrasi sebelum rilis

1. Gunakan koneksi MySQL produksi yang berlaku. `.env` lokal saat audit masih menunjuk PostgreSQL lama; jangan menjalankan migrasi checkout dengan koneksi itu.
2. Tambahkan kunci acak 32-byte sebagai 64 karakter hex pada `CHECKOUT_PROOF_KEY` melalui pengelolaan secret deployment. Jangan menaruh nilai asli di git atau menggunakan nilai uji. Simpan backup kunci di pengelolaan secret; kehilangan atau menggantinya tanpa migrasi membuat bukti lama tidak dapat dibaca.
3. Dengan environment MySQL tujuan yang sudah terpasang, jalankan `pnpm db:migrate-checkout`. Migrasi hanya membuat tabel `checkout_sessions` jika belum ada, tanpa mengubah atau menghapus donasi lama. Backup skema/data sesuai prosedur deployment sebelum rilis. Script tidak mengaktifkan UI.
4. Pasang `CHECKOUT_V2_ENABLED=true` dan `CHECKOUT_PROGRAMS=sedekah` untuk pilot. Flag default mati; jika flag diaktifkan tanpa daftar program, pilot tetap Sedekah.
5. Setelah evaluasi pilot, perluas menjadi `CHECKOUT_PROGRAMS=infaq,sedekah,zakat,wakaf`. Lakukan `pnpm build` dan restart proses deployment sesuai mekanisme hosting yang berlaku.
6. Tautan iklan: `/kontribusi/checkout?program=sedekah&paket=<id-paket-CMS>`. Tambahkan `&mode=custom` untuk langsung memilih Nominal lainnya, serta parameter UTM. Parameter paket salah meminta pemilihan ulang. Jangan menaruh identitas donatur atau token pembayaran pada URL iklan.

Checkout baru membutuhkan MySQL, tabel sesi, kunci enkripsi dan koneksi object storage. Flag belum diaktifkan pada produksi oleh sesi ini. Legacy checkout tetap tersedia untuk program yang belum diaktifkan, dengan pilihan tetap/custom di dalam modal yang sama. Modal memakai scroll native yang dikecualikan dari Lenis, flex child min-height 0, dan tombol kirim mengikuti alur konten agar tidak menutupi kolom.

## Rollback dan layanan

- Nonaktifkan `CHECKOUT_V2_ENABLED` untuk menghentikan pembuatan instruksi baru; endpoint status dan unggah tetap melayani transaksi yang sudah dibuat. Jangan menghapus tabel sesi, kunci enkripsi atau bukti saat rollback.
- Rekening, nominal dan peruntukan checkout baru dilindungi dari perubahan melalui formulir edit admin generik agar tidak berbeda dengan instruksi yang sudah diterima donatur. Gunakan aksi verifikasi dan permintaan perbaikan; bila tujuan/nominal benar-benar berubah, buat transaksi baru dengan pendampingan pengelola.
- Tidak menetapkan kedaluwarsa instruksi otomatis: masa berlaku dan perlakuan transfer terlambat belum diputuskan pengelola. Pembatalan melalui admin tidak otomatis mengembalikan dana; kontak bantuan tetap tersedia jika donatur sudah transfer.
- Rate limit aplikasi 30 permintaan/menit per alamat untuk create/upload bersifat per proses. Untuk beberapa instance, lengkapi pembatasan di ingress. Retensi dan pembersihan bukti lama perlu mengikuti kebijakan operasional yang belum ditetapkan; jangan menjalankan penghapusan otomatis.
- QRIS/VA, perubahan budget/targeting/campaign Meta Ads, dan aktivasi produksi tidak termasuk perubahan yang telah dilakukan.

## Bukti verifikasi

- `pnpm test:checkout`: 8 tes unit lulus.
- Database uji terisolasi: MySQL/MariaDB pada 127.0.0.1:33317, database gvf_checkout_test. Dengan DATABASE_URL menunjuk database itu, `pnpm test:checkout:integration`: 6 tes integrasi lulus. Tes menolak URL database lain dan membersihkan fixture miliknya sendiri.
- Integrasi meliputi delapan jalur program/mode, CMS sebagai sumber harga, snapshot saat harga berubah, retry bersamaan, upload gagal, retry upload, perbaikan bukti, verifikasi bersamaan, total lunas, API origin/token, enkripsi dan akses admin. Object storage dimock; tidak mengunggah bukti ke produksi atau mentransfer dana nyata.
- `pnpm exec tsc --noEmit`: lulus. `pnpm build`: lulus.
- `pnpm check`: terhambat kondisi awal proyek, karena Astro checker tidak mendukung API TypeScript 7.0.2 yang terpasang. Tidak menurunkan versi dependency pada pekerjaan checkout. Build memeriksa sintaks Astro; pemeriksaan tipe Astro penuh masih perlu tooling yang kompatibel sebelum rilis.
- Browser Chromium lokal ukuran 390px: pilihan nominal bebas, pembuatan instruksi Rp75.000, rekening, refresh dan tidak ada overflow diperiksa. Pilihan paket tetap dan pergantian mode diperiksa; perangkat Android/iOS fisik serta browser dalam aplikasi iklan belum diuji.
- Belum menguji pengiriman event ke Meta Events Manager/CAPI produksi, storage produksi atau pembayaran bank nyata. Jalur Purchase lama dipertahankan; pengujian penerimaan event diperlukan sebelum mengarahkan iklan aktif ke checkout baru.
