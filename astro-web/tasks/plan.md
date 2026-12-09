# Rencana Penyederhanaan Checkout Empat Program GVF

Tanggal: 9 Desember 2026. Status: implementasi lokal tahap manual tersedia untuk ditinjau; belum diaktifkan pada produksi.

Revisi keputusan pengguna: paket dan nominal tetap yang tersedia sekarang dipertahankan; tambahkan opsi **Nominal lainnya** pada keempat program.

Koreksi UI pengguna: setiap kartu hanya memiliki satu tombol donasi. Tombol itu membuka satu form dengan dua pilihan nominal tetap/custom di dalamnya. Tidak ada tombol custom terpisah pada kartu. Modal lama juga mengikuti aturan ini dan harus dapat discroll sampai unggah bukti serta tombol kirim tanpa kolom tertutup.

Implementasi: tugas 01–05 tersedia secara lokal dan tugas 06 telah menyiapkan atribusi/event checkout; semuanya masuk review dengan batas pengujian tercatat. Tugas 07 (rilis/evaluasi produksi) dan 08 (QRIS/VA) masih terbuka. Bukti verifikasi, konfigurasi, migrasi, rollback dan keterbatasan terdapat di [checkout-activation.md](checkout-activation.md). Pemeriksaan Astro penuh masih terhambat ketidakcocokan TypeScript bawaan; tidak menganggap gate rilis sudah lulus.

Keputusan operasional sesi ini: pengguna mengonfirmasi rekening BSI 7142263763 yang sama untuk empat program. Minimum nominal bebas tetap Rp10.000 seperti input sebelumnya. Instruksi tidak kedaluwarsa otomatis sampai kebijakan pengelola ditetapkan.

## Perluasan VeraPay yang diminta pengguna

VeraPay telah dipilih sebagai payment hub. Delapan variabel disimpan di .env privat; satu form memuat metode manual dan otomatis. Implementasi lokal, callback authoritative dan batas pengujian tercatat di [verapay-integration.md](verapay-integration.md). Tidak ada deploy atau transaksi live.

## Tujuan

Memudahkan pengunjung iklan menyelesaikan donasi Infak, Sedekah, Zakat, dan Wakaf dengan satu alur konsisten, pencatatan sebelum transfer, dan tanpa konfirmasi WhatsApp berulang.

Audit awal berbasis kode lokal, bukan uji browser produksi atau pengukuran konversi. Empat halaman kontribusi memakai ProgramLayout dan PricingPackagesSection. Paket dapat berasal dari CMS sehingga isi aktual harus diverifikasi saat implementasi. API saat ini baru mencatat transaksi setelah bukti transfer diunggah.

## Batas tahap pertama

- Tetap gunakan transfer manual resmi yang diverifikasi pengelola. Tidak mengasumsikan rekening semua program sama.
- Perbaiki checkout bersama; jangan merombak seluruh landing page.
- Pertahankan paket, harga tetap, dan aturan jumlah paket yang berlaku dari CMS/fallback. Tambahkan Nominal lainnya sebagai pilihan terpisah; jangan mengganti paket lama dengan preset baru.
- Mulai dengan satu tujuan Sedekah sebagai pilot, kemudian perluas ke empat program.
- Pisahkan jenis kontribusi (Infak/Sedekah/Zakat/Wakaf) dari tujuan kampanye (misalnya pangan santri atau pembangunan masjid). Tujuan dan akad mengikuti konfigurasi yang disetujui; jangan menebak dari judul iklan.
- QRIS dinamis/virtual account menjadi fase terpisah, bergantung pada penyedia dan kesiapan operasional.

## Alur yang direncanakan

Iklan bertujuan spesifik → halaman singkat sesuai kampanye → nominal dan data singkat → Buat Instruksi Pembayaran → transaksi tercatat → transfer → unggah bukti sekali → menunggu verifikasi → lunas setelah pemeriksaan admin.

1. Tautan kampanye membawa ID program/tujuan yang valid, nominal awal opsional, serta atribusi iklan. Pengunjung tidak perlu memilih ulang empat program. Parameter URL divalidasi server; nominal awal tetap bisa diubah sesuai aturan kampanye.
2. Halaman memuat foto relevan, ringkasan manfaat, identitas penerima, serta paket dan nominal tetap yang sudah tersedia. Tambahkan pilihan Nominal lainnya; kolom jumlah rupiah hanya muncul saat pilihan itu aktif. Paket tetap dan nominal bebas saling eksklusif, dengan ringkasan total yang jelas sebelum melanjutkan.
3. Formulir awal cukup nama dan nomor WhatsApp untuk pencocokan serta tindak lanjut. Tidak perlu akun/OTP. Nama publik default Hamba Allah; doa dan pilihan nama publik ditawarkan setelah unggah bukti.
4. Instruksi pembayaran memiliki kode transaksi, nominal, rekening penerima, tombol salin, dan tautan kembali yang terlindungi token acak. Nomor transaksi saja tidak memberi akses ke data pribadi.
5. Bukti diunggah ke transaksi yang sama. Pesan akhir: Bukti diterima, menunggu verifikasi. WhatsApp tersedia sebagai bantuan opsional.
6. Kegagalan jaringan, kembali dari aplikasi bank, atau refresh tidak membuat transaksi baru atau menghilangkan pilihan yang sudah disimpan.

### Kebutuhan per program

Pada seluruh program, donatur dapat memilih paket/nominal tetap yang sekarang atau Nominal lainnya. Program, tujuan dan peruntukan tetap tercatat pada kedua pilihan.

| Program | Informasi yang tetap diperlukan |
|---|---|
| Infak | Peruntukan, nominal bebas atau paket sesuai kampanye |
| Sedekah | Tujuan bantuan, nominal bebas atau paket sesuai kampanye |
| Wakaf | Peruntukan dan ringkasan akad; proses penyerahan aset nonuang tetap melalui layanan pendampingan |
| Zakat | Jenis zakat dan nominal; kalkulator opsional, ketentuan dihimpun dari sumber resmi saat implementasi dan ditinjau pengelola |

Jangan menyamakan donasi barang, jasa, atau penyerahan aset dengan checkout uang. Sediakan jalur konsultasi yang jelas untuk bentuk kontribusi tersebut.

### Perilaku pilihan nominal

- Paket tetap: pertahankan harga dan manfaat yang berlaku; jika jumlah paket dapat diubah, total mengikuti harga resmi dikali jumlah paket.
- Nominal lainnya: masukkan jumlah rupiah untuk peruntukan yang dipilih; tidak memakai pengali jumlah paket dan tidak otomatis menjanjikan unit barang, luas tanah, atau manfaat paket tetap.
- Contoh: nominal bebas untuk pembangunan masjid dicatat sebagai dukungan pembangunan masjid, tanpa mengklaim otomatis membeli sejumlah material atau luas tanah tertentu.
- Beralih pilihan memperbarui ringkasan dan hanya mengirim mode aktif. Pertahankan nominal bebas yang sudah diketik selama sesi; jangan menggantinya dengan angka default tersembunyi.
- Validasi nominal kosong, nol, negatif, tidak valid, serta di luar batas yang dikonfigurasi pada UI dan server. Batas mengikuti program/peruntukan; jangan menetapkan minimum baru tanpa dasar konfigurasi.
- Untuk Zakat, nominal lainnya berarti memasukkan jumlah zakat yang sudah dihitung, tanpa mengubah ketentuan perhitungan. Untuk Wakaf, peruntukan dan akad tetap ditampilkan.

## Keputusan teknis yang direncanakan

- Pisahkan pembuatan transaksi, unggah bukti, dan pembacaan status. Nama endpoint ditentukan setelah memeriksa pola API yang berlaku.
- Alur status baru: menunggu_pembayaran → menunggu_verifikasi → lunas. Bukti ditolak dapat kembali ke proses perbaikan bukti dengan alasan. Kedaluwarsa atau pembatalan tidak menghapus rekam transaksi. Nama final harus diselaraskan dengan seluruh filter admin dan skema yang ada.
- Pembuatan instruksi bersifat idempoten; klik ganda/retry mengembalikan transaksi yang sama. Unggah ulang tidak menggandakan donasi atau total terhimpun.
- Program, paket, harga, minimum, dan rekening ditentukan server. Simpan snapshot peruntukan, nominal, dan rekening agar instruksi lama tidak berubah saat CMS diperbarui.
- Bedakan mode paket tetap dan nominal lainnya pada kontrak API dan rekam transaksi. Mode paket memakai harga server; mode nominal lainnya menerima jumlah donatur yang divalidasi server beserta peruntukannya. Jangan memberi label paket tetap atau mengirim jumlah paket pada donasi nominal bebas.
- Status lunas hanya ditetapkan admin berwenang atau kelak webhook terverifikasi. Unggah bukti tidak dianggap pembayaran berhasil.
- Pertahankan API lama selama transisi bila masih dipakai. Periksa konsumen sebelum menghapusnya.
- Pertahankan Golos Text, palet biru GVF, ikon SVG, target sentuh minimal 44px, fokus keyboard, pesan kesalahan dekat kolom, dan satu CTA utama per tahap.
- Tidak menyimpan bukti atau data pribadi di URL/analytics. Tautan status memakai token tidak mudah ditebak; penyimpanan bukti memerlukan akses terbatas dan kebijakan retensi.

## Daftar tugas dan dependensi

Sumber status kerja: Kanban `../kanban/kanban.md` dan Beads `../.beads/tasks.json`. Detail penerimaan berikut menjadi spesifikasi tiap ID; jangan membuat daftar todo lain.

### GVF-CO-01 — Validasi kontrak alur dan operasional (S)

Dependensi: tidak ada. Lingkup: konfigurasi empat program, model transaksi, peta konsumen API.

Penerimaan: (1) Matriks jenis kontribusi/tujuan/rekening/akad disepakati berdasarkan CMS dan konfirmasi pengelola. (2) Status, minimum nominal, penolakan bukti dan kebijakan masa berlaku terdokumentasi. (3) Jalur lama dan pengaruh ke laporan/admin dipetakan.

Verifikasi: baca sumber dan konfigurasi aktual, cocokkan satu contoh untuk setiap program; tidak melakukan transaksi produksi. Berkas kandidat: data program, schema, donations, API submit. Ketidakpastian rekening/akad diselesaikan sebelum jalur bersangkutan dirilis.

### GVF-CO-02 — Pilot Sedekah: catat sebelum transfer (M)

Dependensi: 01. Lingkup: model transaksi, API pembuatan, instruksi pembayaran pilot.

Penerimaan: (1) Satu pengajuan membuat satu transaksi menunggu pembayaran tanpa memerlukan bukti, baik dari paket tetap yang sekarang maupun Nominal lainnya. (2) Server memvalidasi program, mode nominal, paket/harga atau nominal bebas; retry tidak menggandakan transaksi. (3) Instruksi dapat dibuka kembali dengan token dan snapshot yang sama, termasuk mode dan peruntukan yang dipilih.

Verifikasi: tes integrasi kedua mode, manipulasi harga paket, nominal kosong/nol/negatif/di luar batas, perpindahan pilihan, klik ganda, akses token salah, dan refresh. Kandidat: schema/migrasi bila diperlukan, donations, endpoint baru, komponen instruksi; maksimum sekitar lima berkas per potongan implementasi, pecah jika lebih luas.

### GVF-CO-03 — Pilot Sedekah: unggah sekali dan selesai (M)

Dependensi: 02. Lingkup: endpoint bukti, UI konfirmasi, akses bukti.

Penerimaan: (1) Unggah menempel pada transaksi yang sama dan mengubah status menjadi menunggu verifikasi. (2) Gagal unggah bisa dicoba lagi tanpa kehilangan instruksi atau membuat donasi baru. (3) WhatsApp opsional dan tidak perlu mengirim bukti ulang.

Verifikasi: format/ukuran berkas, token salah, retry jaringan, unggah ulang dan pesan status. Kandidat: endpoint bukti, storage helper, PricingPackagesSection dan komponen status.

### Checkpoint A — Pilot lengkap

- [ ] Pembuatan sampai unggah bukti berhasil dalam browser HP; data bertahan saat pindah aplikasi.
- [ ] Satu transaksi tetap satu saat retry; bukti bukan status lunas.
- [ ] `pnpm check` dan `pnpm build` lulus, atau kegagalan lama dipisahkan dengan bukti.

### GVF-CO-04 — Admin memverifikasi status baru (M)

Dependensi: 03. Lingkup: daftar/admin verifikasi dan agregat donasi.

Penerimaan: (1) Admin membedakan belum bayar, menunggu verifikasi, bukti perlu diperbaiki, dan lunas. (2) Pengunjung dapat melihat alasan perbaikan tanpa membuka data orang lain. (3) Hanya lunas masuk total terhimpun dan feed publik; donasi lama tetap terbaca.

Verifikasi: uji setiap transisi, izin admin, rekonsiliasi total sebelum/sesudah dan perilaku event pembayaran. Kandidat: donations, API admin, skrip admin donatur, tabel admin dan status publik.

### GVF-CO-05 — Tautan iklan dan perluasan empat program (M)

Dependensi: 01, 04. Lingkup: rute checkout/tautan kampanye dan konfigurasi program.

Penerimaan: (1) Tautan valid langsung memilih tujuan yang sesuai iklan; parameter salah memberi pemulihan yang jelas. (2) Keempat program mempertahankan paket/nominal tetap yang sekarang dan menyediakan nominal custom dalam satu form yang dibuka dari satu tombol per kartu; nominal bebas tidak menjanjikan unit manfaat paket. (3) Nama publik/doa tidak menghambat pembayaran, jalur nonuang tetap tersedia; modal dapat discroll sampai seluruh kolom dan tombol kirim.

Verifikasi: dua skenario lengkap per program (paket tetap dan Nominal lainnya), perpindahan mode tanpa total/isian keliru, kecocokan paket/harga lama dengan CMS/fallback, tautan lama, serta UI HP 360/390px dan desktop. Kandidat: rute checkout, konfigurasi kampanye, komponen checkout, tautan CTA dan stylesheet.

### GVF-CO-06 — Atribusi dan funnel iklan (M)

Dependensi: 02, 05. Lingkup: penyimpanan atribusi dan pengiriman event.

Penerimaan: (1) Atribusi UTM/fbclid dan identifier Meta yang relevan bertahan dari landing ke transaksi sesuai pengaturan privasi. (2) Bedakan checkout dimulai, instruksi dibuat, bukti diterima, dan pembayaran lunas; Purchase hanya dari lunas terverifikasi. (3) Retry/verifikasi ulang tidak menggandakan event Purchase dan tidak mengirim data pribadi mentah ke analytics.

Verifikasi: transaksi uji, pemeriksaan payload dan deduplikasi memakai mekanisme pengujian yang tersedia; tidak mengirim event donasi palsu ke produksi. Kandidat: MetaPixel, API create, donations, meta-donations, migrasi bila dibutuhkan. Integrasi mengikuti dokumentasi resmi terbaru saat implementasi.

### Checkpoint B — Siap evaluasi rilis

- [ ] Semua tugas 01–06 memenuhi penerimaan; regression alur lama dan laporan publik lulus.
- [ ] Uji browser nyata Android/iOS atau catat perangkat yang belum teruji; termasuk browser dalam aplikasi iklan bila tersedia.
- [ ] Keyboard/fokus, kontras aktual, target 44px, loading/error, tombol kembali, refresh dan jaringan putus diperiksa.
- [ ] Rencana backup, migrasi kompatibel, aktivasi bertahap dan rollback disiapkan sebelum produksi.

### GVF-CO-07 — Rilis bertahap dan evaluasi (S)

Dependensi: checkpoint B. Lingkup: aktivasi satu kampanye pilot lalu perluasan.

Penerimaan: (1) Rilis dan rollback dapat dilakukan tanpa menghapus transaksi baru. (2) Funnel pilot dibandingkan dengan baseline per program/perangkat/sumber yang sebanding. (3) Keputusan perluasan didasarkan pada pembayaran lunas, masalah operasional dan cukup data; tidak menjanjikan kenaikan persentase tanpa bukti.

Verifikasi: smoke test setelah rilis, rekonsiliasi transaksi dan observasi satu siklus verifikasi admin. Berkas kandidat: konfigurasi aktivasi dan catatan rilis. Publikasi produksi merupakan tindakan terpisah dari penyusunan rencana ini.

### GVF-CO-08 — Evaluasi pembayaran otomatis (S, backlog lanjutan)

Dependensi: 01; dapat diteliti sebelum pilot selesai, bukan syarat tahap manual.

Penerimaan: (1) Bandingkan penyedia QRIS dinamis/VA berdasarkan kelayakan lembaga, biaya, settlement, kanal dan rekonsiliasi. (2) Pengelola memilih penyedia serta rekening/akad yang tepat. (3) Susun rencana terpisah untuk sandbox, verifikasi signature webhook, idempotensi dan pembayaran terlambat.

Verifikasi: dokumentasi resmi dan sandbox setelah penyedia dipilih. Tidak memasang gateway atau menjanjikan QRIS sebelum keputusan tersebut.

### GVF-CO-09 — Integrasi VeraPay dan pilihan metode bayar

Dependensi: 02, 05, 06, 08. Status: in review, belum deploy. Lingkup: client provider, invoice idempoten, callback, rekonsiliasi server dan metode bayar pada form lama/baru.

Penerimaan: (1) Satu form dengan nominal tetap/custom dan metode manual/otomatis; rahasia hanya di server. (2) Satu intent menghasilkan satu invoice; callback hanya melunaskan setelah konfirmasi order, nominal dan IDR dari server provider, tanpa menggandakan total saat retry. (3) Manual tetap berfungsi dan otomatis tanpa unggah bukti.

Verifikasi: 9 unit + 7 integrasi lokal dengan provider dimock, tsc/build, serta UI browser tanpa pembayaran live. Detail migrasi dan kontrak callback unsigned ada pada verapay-integration.md.

## Ukuran keberhasilan

Catat per kampanye/program/perangkat: kunjungan landing, checkout dimulai, instruksi dibuat, bukti diterima, pembayaran lunas. Ukur kunjungan→lunas dan instruksi→lunas, waktu dari instruksi ke bukti serta waktu verifikasi admin. Bedakan gagal bayar, belum transfer, dan menunggu verifikasi. Jumlah klik WhatsApp bukan ukuran donasi berhasil. Ambil baseline sebelum perubahan; bandingkan cohort dalam jendela verifikasi yang sama.

## Risiko dan mitigasi

| Risiko | Mitigasi |
|---|---|
| Transaksi belum bayar ikut terhitung | Filter lunas diuji pada seluruh agregat publik/admin |
| Pengunjung kehilangan instruksi | Halaman pembayaran dapat dilanjutkan; penyimpanan minimal dan tautan bertoken |
| Transaksi ganda saat retry | Idempotensi di server dan constraint yang sesuai |
| Kebocoran bukti/data pribadi | Token acak, otorisasi, akses berkas terbatas, pembatasan upload/rate dan retensi |
| Parameter iklan mengubah harga/tujuan | Validasi server dan snapshot konfigurasi |
| Perubahan merusak checkout lama | Migrasi aditif, kompatibilitas API sementara dan rollout bertahap |
| Sinyal iklan salah | Purchase hanya lunas, uji deduplikasi dan jalur CAPI yang sudah ada |

## Keputusan yang masih perlu dikunci saat implementasi

Akad/peruntukan dari paket CMS tetap ditampilkan; rekening bersama dan batas nominal bebas telah dikunci di atas. Kampanye Sedekah pilot; kebijakan kedaluwarsa serta transfer terlambat; waktu layanan verifikasi; retensi bukti; pilihan penyedia pembayaran otomatis masih perlu dikunci sebelum perluasan operasional. VeraPay telah dipilih; channel QRIS/VA yang tersedia perlu diperiksa pada konfigurasi merchant sebelum diklaim.

## Pencatatan sesi

Penyusunan rencana awal tidak mengubah aplikasi. Setelah pengguna meminta eksekusi, kode dan migrasi aditif disiapkan, lalu diuji pada database lokal terisolasi. Produksi dan konfigurasi campaign Meta Ads belum diubah. Checkpoint vault memuat hasil implementasi dan batas pengujian, tanpa kredensial. MCP Obsidian gagal karena perbedaan kapitalisasi path vault; pembacaan sumber lokal menjadi fallback.
