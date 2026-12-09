# PRD — CATETAMU — Aplikasi Web Manajemen Acara Pesta

**Dokumen:** Product Requirements Document (PRD)  
**Produk:** CATETAMU — aplikasi web manajemen acara pesta dengan pemindai buku tamu  
**Platform:** Web — TypeScript / Bun (lihat Bagian 9; tumpukan Rust yang diusulkan pada v1.0–v1.9 tidak dipakai dalam implementasi)  
**Versi:** 1.10 — Penyelarasan dengan aplikasi yang sudah live: PWA nyata, gerbang login tunggal dan kunci pemilik via POST, penguatan keamanan (PBKDF2, token ter-hash, enkripsi AES-GCM, rate limit, gate /files/), popup Pindai Foto / Tambah Manual, undangan digital Versi 2.0 yang sudah dibangun dan live (tautan langsung /u/, kode mengikuti judul acara, Tempel daftar tamu, RSVP dengan guard anti-timpa), endpoint dashboard live, Hapus keluarga, nav HP 4 + Lainnya, toggle penyedia OCR dan resolusi model Gemini per-scan, aturan kuota scan gratis seumur hidup beserta tombol Lihat Paket, perbaikan alur (tiket keluarga, guard fuzzy RSVP, tolak approve harga null, pesan sesi kedaluwarsa, pencarian nominal, tanggal ekspor Asia/Jakarta, nominal kosong default Rp 50.000), dan Bagian 19 baru yang mencatat jujur celah yang masih terbuka  
**Status:** Live sejak 6 Desember 2026 di https://catetamu.galaxynet.my.id  
**Bahasa aplikasi:** Bahasa Indonesia

## Riwayat versi

| Versi | Ringkasan |
|---|---|
| 1.0–1.6 | Inti MVP: scan / preview / rangkuman, OCR tanpa GPU, tambah manual, isolasi tenant, model layanan pemilik server; undangan digital direncanakan sebagai Versi 2.0 |
| 1.7 | Nama CATETAMU; harga dan langganan gratis / premium; kunci OCR bertingkat per paket; undangan anggota keluarga lewat tautan per acara; undangan digital tanpa login; ekspor Excel / PDF |
| 1.8 | Panel pengaturan paket dinamis pemilik; pembayaran transfer bank dengan verifikasi manual; masa berlaku dinamis (sekali pakai / bulanan / 1 tahun); data tetap tersimpan setelah paket habis |
| 1.9 | Tujuh fasilitas pemilik aplikasi (Bagian 5.16) |
| 1.10 | Penyelarasan dengan aplikasi live (lihat baris Versi di atas); tumpukan teknologi dikoreksi ke TypeScript / Bun / SQLite; undangan digital Versi 2.0 dinyatakan selesai dan live; Bagian 19 baru: celah yang masih terbuka |

## 1. Ringkasan produk

CATETAMU membantu penyelenggara acara pesta — seperti hajatan, khitanan, dan pernikahan — mencatat siapa saja tamu yang datang dan berapa nominal yang mereka berikan, tanpa harus mengetik ulang buku tamu satu per satu.

Pengguna cukup memfoto halaman buku tamu atau daftar amplop. Aplikasi memindai foto tersebut, mengenali tulisan tangan, lalu menampilkan preview hasil scan dalam bentuk tabel yang bisa diperiksa dan dikoreksi. Data hanya tersimpan setelah pengguna mengonfirmasi kebenarannya.

Aplikasi sudah live dan dapat dipasang sebagai PWA di ponsel (manifest + service worker; ikon dan app shell di-cache, data tidak pernah di-cache) — pengguna dapat menambahkannya ke layar utama dan membukanya seperti aplikasi.

Tidak semua pemberian tercatat di buku tamu fisik. Sebagian pemberian dikirim lewat transfer bank, tanpa tamu menulis apa pun di buku tamu. Untuk kasus seperti itu, aplikasi menyediakan opsi tambah data manual: pengguna cukup mengetik Nama, Alamat, dan Nominal lewat formulir — tanpa mengunggah atau memindai bukti transfer, karena bukti transfernya sendiri masuk dan tersimpan di bank. Data manual diperlakukan sama seperti data hasil scan — masuk ke pencarian, pencocokan nama pintar, dan rangkuman acara yang sama, tanpa penanda sumber apa pun.

CATETAMU dipakai bersama keluarga. Pemilik akun dapat melakukan semuanya, sedangkan anggota keluarga yang diundang dengan akunnya sendiri dapat membantu memasukkan data, tetapi hanya dapat mengubah data yang dia input sendiri.

Aplikasi ini tidak menutup kemungkinan dipakai oleh banyak keluarga sekaligus. Karena itu setiap keluarga diperlakukan sebagai **tenant terpisah** dengan isolasi data yang ketat: data acara, tamu, nominal, dan rangkuman satu keluarga tidak boleh terlihat, dicari, dicocokkan, atau ditotalkan dengan data keluarga lain. Pencarian dan pencocokan nama pintar hanya berjalan di dalam keluarga yang sama. Aturan isolasi ini dirinci pada Bagian 5.9 dan ditegakkan pada model data, arsitektur, dan kriteria penerimaan — kebocoran data antar keluarga diperlakukan sebagai cacat kritis (blocking).

**Model layanannya:** kami sebagai **pemilik server / pemilik aplikasi** menyediakan dan menawarkan aplikasi ini sebagai layanan ke banyak keluarga pengguna. Pemilik server menjalankan server, menjaga aplikasi tetap tersedia, dan menyediakan fitur-fitur pada PRD ini; pengguna cukup mendaftar, membuat akun keluarganya, lalu memakai fitur sesuai peran di keluarganya masing-masing. Pemilik server bukan pemilik data keluarga: isi data tamu, nominal, foto, dan rangkuman tetap milik keluarga yang bersangkutan dan tidak dapat dilihat pemilik server melalui aplikasi (lihat Bagian 5.10).

**Pengaturan paket bersifat dinamis:** pemilik aplikasi memiliki panel pengaturan khusus untuk mengatur bagian gratis dan berbayar tanpa mengubah kode — batas gratis scan, harga paket, masa berlaku, dan fitur mana saja yang termasuk premium dapat diubah dari panel tersebut dan langsung berlaku sesuai aturan pada Bagian 5.15. Pembayaran paket dilakukan **via transfer bank** dan **diverifikasi manual oleh pemilik**. Masa berlaku paket juga dinamis karena kebutuhan pengguna berbeda-beda: ada paket **sekali pakai per acara** untuk acara yang hanya dipakai satu kali, paket **bulanan**, dan paket **1 tahun**. Setelah masa berlaku paket habis — termasuk langganan 1 tahun — **data pengguna tetap tersimpan dan tidak terhapus**: akses premium berhenti, tetapi data tetap dapat dilihat, dicari, dan diekspor, dan paket dapat diaktifkan kembali dengan berlangganan lagi (lihat Bagian 5.15).

**Fasilitas pemilik aplikasi bersifat lengkap dan terbatas pada metadata layanan:** selain panel pengaturan paket (Bagian 5.15), pemilik aplikasi memiliki tujuh fasilitas pada Bagian 5.16 — dashboard pemilik yang lengkap, kelola pengguna / keluarga, kelola API key server, perpanjang / beri paket manual, pengumuman ke pengguna, laporan pemilik, dan bantuan / dukungan. Seluruh fasilitas ini hanya untuk pemilik aplikasi / pemilik server, dan **tidak satu pun membuka akses ke isi data** acara, tamu, nominal, foto, atau rangkuman keluarga mana pun. Bantuan / dukungan yang membutuhkan melihat data hanya boleh dilakukan atas persetujuan pemilik akun keluarga tersebut (Bagian 5.16.7).

Aplikasi juga menyediakan **undangan digital (Versi 2.0, sudah live)**: pengguna membuat undangan dari template, membagikannya lewat tautan dan WhatsApp, tamu masuk ke daftar tamu acara dan dapat memberi RSVP, dan daftar itu terhubung dengan pencatatan buku tamu dan nominal setelah acara. Ruang lingkupnya dirinci pada Bagian 5.11 — fitur ini **tidak mengubah inti MVP**, yang tetap berfokus pada buku tamu.

Setelah tersimpan, data dapat dicari berdasarkan nama dan alamat, dicocokkan secara pintar dengan data tamu lama, dan dirangkum antar acara. Dengan begitu, ketika pengguna mendapat undangan balasan dari seseorang, pengguna dapat melihat riwayatnya secara pasti — misalnya tamu tersebut pernah memberi Rp100.000 saat khitanan dan Rp100.000 saat pernikahan, total Rp200.000 — dan tidak perlu lagi menebak-nebak nominal yang pantas diberikan.

## 2. Masalah yang diselesaikan

- Buku tamu ditulis tangan, sulit dibaca kembali, dan mudah hilang atau rusak.
- Pencatatan manual ke spreadsheet memakan waktu dan rawan salah ketik, terutama untuk acara dengan ratusan tamu.
- Penyelenggara sering mengadakan acara lebih dari sekali dalam beberapa tahun, tetapi tidak punya rekap gabungan per tamu.
- Saat menerima undangan dari tamu lama, pengguna lupa nominal yang dulu diberikan tamu tersebut, sehingga pemberian balasan hanya berdasarkan perkiraan.
- Pemberian yang dikirim lewat transfer bank tidak tercatat di buku tamu fisik, sehingga mudah terlewat dari catatan bila hanya mengandalkan scan foto.
- Bila aplikasi dipakai banyak keluarga, data antar keluarga berisiko tercampur — terlihat, tertukar, atau tertotal bersama — bila isolasi antar keluarga tidak dirancang sejak awal.

## 3. Tujuan produk

- Mengubah foto buku tamu menjadi data terstruktur yang akurat dalam waktu kurang dari 1 menit per halaman.
- Menyediakan pencarian tamu berdasarkan nama dan alamat yang hasilnya muncul secara instan.
- Menyediakan rangkuman per orang yang menotalkan nominal dari semua acara.
- Mencegah data ganda melalui pencocokan nama pintar, tanpa pernah menggabungkan data secara otomatis tanpa persetujuan pengguna.
- Menjamin isolasi data antar keluarga: setiap keluarga hanya pernah melihat, mencari, mencocokkan, dan menotalkan datanya sendiri.

### 3.1 Bukan tujuan pada versi awal

- Undangan digital **bukan lagi** pengembangan lanjutan: Versi 2.0 sudah dibangun dan live (Bagian 5.11) — template, tautan undangan langsung, pengiriman lewat WhatsApp, daftar tamu undangan, dan RSVP tanpa login. Fokus inti tetap scan buku tamu, tambah data manual, pencarian, pencocokan, dan rangkuman.
- Bukan aplikasi pembayaran; nominal hanya dicatat, tidak ditransfer melalui aplikasi. Transfer bank terjadi di luar aplikasi, bukti transfernya masuk ke bank, dan aplikasi tidak menyimpan, tidak mengunggah, dan tidak memindai bukti transfer.
- Tidak menggantikan buku tamu fisik; aplikasi adalah alat pencatatan setelah acara.

## 4. Pengguna dan skenario utama

### 4.1 Pengguna utama dan peran akun

Penyelenggara acara keluarga yang mengadakan acara berulang dalam jangka beberapa tahun, mencatat tamu dalam jumlah besar, dan ingin membalas pemberian tamu secara sepadan di kemudian hari. Pengguna diasumsikan memakai ponsel sebagai perangkat utama untuk memfoto dan mencari data.

Aplikasi tidak terbatas pada satu akun dan tidak terbatas pada satu keluarga. Setiap **Keluarga** adalah satu tenant: satu pemilik akun beserta anggota keluarga yang diundangnya. Satu keluarga dapat dibantu oleh beberapa akun keluarga lain yang saling membantu memasukkan data ke acara yang sama. Ada dua peran, dan keduanya hanya berlaku **di dalam keluarga tersebut**:

| Peran | Hak akses |
|---|---|
| **Pemilik akun** | Dapat melakukan semuanya **di dalam keluarganya sendiri**: membuat dan mengelola acara, memindai foto, menambah, mengedit, dan menghapus data apa pun — termasuk data yang diinput anggota keluarga — mengatur API key OCR miliknya bila ia pada paket gratis (pada paket berbayar key diaturkan pemilik server, Bagian 5.8), mengundang dan mencabut akses anggota keluarga per acara, dan melihat seluruh pencarian dan rangkuman keluarganya. Pemilik akun **tidak dapat melihat keluarga lain sama sekali** |
| **Anggota keluarga** | Akun keluarga lain yang diundang oleh pemilik **lewat tautan undangan per acara** (lihat Bagian 5.14). Hanya dapat mengakses **acara yang mengundangnya** pada keluarga tersebut — undangan untuk satu acara tidak membuka acara lain milik keluarga yang sama, kecuali ia juga diundang ke acara tersebut. Bila diundang ke acara oleh lebih dari satu keluarga, ia memilih keluarga / acara aktif dan hanya melihat data yang diundangnya tersebut. Dapat melihat data acara keluarga tersebut, menambah data baru (scan maupun manual), dan mencari serta melihat rangkuman keluarga tersebut. **Hanya dapat mengubah dan menghapus data yang dia input sendiri**; data yang diinput pemilik atau anggota keluarga lain tidak dapat diubah atau dihapus olehnya |
| **Pemilik server / pemilik aplikasi (operator layanan)** | Pihak yang menyediakan aplikasi ini sebagai layanan ke banyak keluarga pengguna (lihat Bagian 5.10 dan 5.15). Mengelola server, ketersediaan aplikasi, pendaftaran layanan, dan template undangan digital global. Melalui **panel pengaturan pemilik aplikasi**, ia mengatur paket secara dinamis — batas gratis scan, harga paket, masa berlaku paket, dan fitur premium — tanpa mengubah kode, serta memverifikasi manual pembayaran paket yang masuk via transfer bank dan mengaktifkan paket setelah pembayaran terverifikasi. Melalui **fasilitas pemilik aplikasi (Bagian 5.16)**, ia juga melihat dashboard pemilik, mengelola pengguna / keluarga dan status paketnya, mengelola API key server dan batas pemakaian OCR per keluarga, memperpanjang / memberi paket manual, mengirim pengumuman, melihat laporan pemilik, dan menjawab tiket bantuan / dukungan. **Bukan peran di dalam keluarga mana pun:** pemilik server tidak memiliki akses lewat aplikasi untuk melihat isi data acara, tamu, nominal, foto, atau rangkuman keluarga pengguna; yang dapat dikelolanya hanya metadata operasional dan langganan layanan, misalnya status akun, jumlah keluarga terdaftar, dan status paket / pembayaran, tanpa isi datanya |

Setiap Catatan Tamu mencatat siapa yang menginputnya (`diinput_oleh`) dan keluarga pemiliknya (`keluarga_id`), agar aturan di atas dapat ditegakkan. Pencocokan nama pintar dan rangkuman tetap bekerja atas seluruh data acara **di dalam keluarga yang sama**, terlepas dari siapa yang menginputnya — dan tidak pernah menyentuh data keluarga lain.

### 4.2 Skenario utama

- **Setelah acara selesai:** Pengguna memfoto buku tamu halaman demi halaman, memeriksa preview hasil scan, mengoreksi seperlunya, lalu menyimpan data per acara.
- **Saat menerima undangan:** Pengguna mencari nama pengundang, melihat riwayat nominal orang tersebut di semua acara sebelumnya, lalu memutuskan nominal balasan berdasarkan data, bukan ingatan.
- **Saat memasukkan tamu baru:** Aplikasi memberi tahu jika nama dan alamat tamu tersebut mirip dengan data lama, sehingga pengguna dapat menautkannya ke orang yang sama dan riwayatnya menyatu.
- **Saat pemberian datang lewat transfer bank:** Pemberian dikirim lewat transfer bank, sehingga tidak ada baris di buku tamu yang bisa dipindai. Pengguna membuka acara terkait, memilih Tambah Data Manual, cukup mengetik Nama, Alamat, dan Nominal, lalu menyimpan. Tidak perlu mengunggah atau memindai bukti transfer — bukti tersebut masuk ke bank. Data tersebut langsung dapat dicari dan ikut terhitung di rangkuman.
- **Saat keluarga membantu input:** Pemilik acara membuat tautan undangan untuk acara tersebut dan membagikannya. Calon anggota membuka tautan, masuk (atau mendaftar dulu bila belum punya akun), lalu menerima notifikasi di dalam aplikasi: *"Anda terundang sebagai anggota keluarga A untuk acara [nama acara]"* dengan tombol **Gabung**. Setelah menekan Gabung, data acara keluarga A tersebut tampil untuknya dan ia dapat membantu memindai atau menambah data. Undangan ini hanya berlaku untuk acara tersebut.
- **Saat anggota keluarga membuat acaranya sendiri:** Anggota keluarga A yang membantu di acara keluarga lain tetap dapat membuat acara sendiri dengan akunnya yang sama. Acara miliknya sendiri adalah acara pada keluarganya sendiri dan **terpisah penuh** dari acara keluarga A yang ia bantu — daftar tamu, nominal, dan rangkumannya tidak tercampur, tidak terlihat satu sama lain, dan tidak ditotalkan bersama. Aplikasi membedakan dengan jelas acara milik sendiri dan acara yang ia bantu sebagai anggota. Bila ia salah memasukkan nominal, ia dapat mengedit data yang ia input sendiri; untuk mengoreksi data milik orang lain, ia meminta pemilik akun atau penginput data tersebut.
- **Saat keluarga lain memakai aplikasi yang sama:** Keluarga lain mendaftar dan memakai aplikasi secara bersamaan. Tidak satu pun dari mereka — pemilik maupun anggota — dapat melihat, mencari, mencocokkan, atau menotalkan data keluarga pertama, meskipun nama tamu dan alamatnya kebetulan sama persis. Bagi setiap keluarga, aplikasi terasa seolah hanya berisi datanya sendiri.
- **Saat pemilik server menawarkan layanan:** Pemilik server membuka pendaftaran, keluarga pengguna mendaftar sendiri, membuat keluarganya, mengundang anggota keluarganya per acara lewat tautan undangan, mengatur API key OCR-nya bila ia pada paket gratis (pengguna berbayar diaturkan oleh pemilik server), dan langsung memakai fitur yang tersedia. Pemilik server menjaga layanan tetap berjalan tanpa ikut melihat isi catatan tamu keluarga mana pun.
- **Saat pemilik aplikasi mengatur paket:** Pemilik aplikasi membuka panel pengaturan pemilik, lalu mengubah misalnya batas halaman scan gratis, harga paket sekali pakai per acara, harga paket bulanan, harga paket 1 tahun, lama masa berlaku masing-masing paket, atau fitur mana saja yang termasuk premium. Perubahan disimpan sebagai pengaturan layanan — tanpa mengubah kode dan tanpa perlu rilis ulang — dan halaman paket yang dilihat pengguna menampilkan nilai terbaru tersebut.
- **Saat pengguna membeli paket berbayar:** Pengguna memilih paket (misalnya sekali pakai untuk satu acara yang hanya dipakai satu kali, atau langganan 1 tahun), melihat instruksi pembayaran dan nomor rekening tujuan yang diatur pemilik, lalu membayar **via transfer bank** di luar aplikasi. Pengguna menandai pembayaran sebagai sudah ditransfer di aplikasi. Pemilik aplikasi memeriksa mutasi / bukti masuk di banknya, lalu **memverifikasi manual** pembayaran tersebut di panel pemilik; setelah terverifikasi, paket pengguna aktif sesuai masa berlakunya. Bila pembayaran tidak ditemukan, pemilik menolak verifikasi dan paket tidak aktif.
- **Saat masa berlaku paket habis:** Paket berbayar pengguna berakhir — misalnya paket sekali pakai selesai setelah acaranya, atau langganan 1 tahun habis masa berlakunya. Akses premium berhenti (misalnya scan tambahan dan API key yang diaturkan pemilik server tidak lagi dapat dipakai), tetapi **seluruh data pengguna tetap tersimpan dan tidak terhapus**: acara, tamu, nominal, dan rangkuman tetap dapat dilihat, dicari, dan diekspor. Bila pengguna berlangganan lagi, paket aktif kembali dan data lama yang sama langsung dapat dipakai lagi tanpa perlu memasukkan ulang.
- **Saat pemilik memantau layanan dari dashboard pemilik:** Pemilik aplikasi membuka dashboard pemilik dan langsung melihat jumlah keluarga terdaftar, paket aktif dan yang hampir habis, pembayaran yang menunggu verifikasi, total scan bulan ini, dan pemakaian kuota OCR server — semuanya sebagai angka metadata layanan, tanpa satu pun nama tamu, alamat, nominal, foto, atau rangkuman keluarga mana pun.
- **Saat pemilik mengelola pengguna / keluarga:** Pemilik melihat daftar keluarga beserta status akun dan status paketnya, menonaktifkan sementara akun yang menyalahgunakan layanan, mengatur ulang akses akun tersebut, atau mengaktifkannya kembali — tanpa membuka isi data keluarga tersebut.
- **Saat pemilik mengelola API key server:** Pemilik melihat pemakaian key Chandra / Gemini milik server per keluarga (dalam jumlah halaman / request, bukan isi scan), mengganti key server bila diduga bocor, dan menetapkan batas pemakaian per keluarga agar satu keluarga tidak menghabiskan kuota semua orang. Key server tidak pernah ditampilkan utuh kepada pengguna.
- **Saat pemilik memberi / memperpanjang paket manual:** Pemilik memberi paket gratis percobaan kepada keluarga tertentu, memperpanjang paket yang pembayarannya terlambat terverifikasi, atau membatalkan paket dan mencatat pengembalian dana (refund) — setiap tindakan dicatat siapa yang melakukan, kapan, untuk keluarga mana, dan alasannya.
- **Saat pemilik mengirim pengumuman:** Pemilik menulis pengumuman — misalnya perubahan harga, perawatan server, atau fitur baru — memilih sasarannya (semua keluarga atau kelompok tertentu), lalu pengumuman tampil sebagai pemberitahuan di dalam aplikasi untuk keluarga sasaran.
- **Saat pemilik melihat laporan bisnisnya:** Pemilik membuka laporan pemilik untuk melihat rekap pemasukan dari transfer yang terverifikasi, paket yang paling laku, dan keluarga aktif per bulan — hanya angka rekap layanan, tanpa isi data keluarga.
- **Saat pengguna meminta bantuan:** Pengguna membuat tiket bantuan dari dalam aplikasi dan menjelaskan masalahnya. Pemilik membalas tiket tersebut dari panel pemilik. Bila penyelesaian masalah membutuhkan melihat data keluarga tersebut, pemilik wajib meminta persetujuan pemilik akun keluarga itu terlebih dahulu; tanpa persetujuan, pemilik tidak melihat isi datanya dan hanya membantu dari keterangan pengguna dan metadata layanan.
- **Saat undangan digital dipakai (Versi 2.0):** Pengguna memilih template yang disediakan pemilik server, mengisi detail acara, membuat daftar tamu undangan, lalu membagikan tautan undangan lewat WhatsApp. Tamu membuka tautan, melihat undangan, dan memberi RSVP. Setelah acara, daftar tamu undangan tersebut menjadi pembanding untuk pencatatan buku tamu: tamu yang datang dan memberi dicocokkan lewat pencocokan nama pintar di dalam keluarga yang sama, lalu nominalnya tercatat seperti biasa.

## 5. Ruang lingkup fitur inti

### 5.1 Manajemen acara

Pengguna dapat membuat, mengubah, dan menghapus acara. Setiap acara minimal berisi:

| Field | Keterangan |
|---|---|
| Nama acara | Contoh: Khitanan Rizki, Pernikahan Sari & Budi |
| Jenis acara | Hajatan, khitanan, pernikahan, ulang tahun, lainnya |
| Tanggal acara | Tanggal pelaksanaan |
| Lokasi | Opsional |
| Catatan | Opsional |

Satu pengguna dapat memiliki banyak acara dari tahun yang berbeda. Semua data tamu selalu terikat ke satu acara tertentu, dan setiap acara selalu terikat ke tepat satu keluarga (`keluarga_id`). Acara satu keluarga tidak pernah muncul di daftar, pencarian, atau rangkuman keluarga lain.

### 5.2 Scan foto buku tamu dengan deteksi tulisan tangan

- Pengguna mengunggah foto dari kamera ponsel atau galeri, dalam format JPG, PNG, atau WebP.
- Satu kali scan dapat berisi banyak baris tamu dalam satu halaman buku tamu.
- Mesin Optical Character Recognition (OCR) wajib mendukung tulisan tangan berbahasa Indonesia, bukan hanya teks cetak.
- OCR dijalankan **tanpa GPU di sisi aplikasi**: semua pemrosesan berat dilakukan oleh layanan API penyedia (lihat Bagian 9.3). Aplikasi hanya mengirim foto dan menerima hasil terstruktur.
- Urutan prioritas penyedia OCR: **(1) Datalab / Chandra API sebagai jalur utama, (2) Gemini AI Studio sebagai cadangan, (3) Google Cloud Vision sebagai opsi terakhir,** dan Tesseract lokal di CPU hanya sebagai fallback darurat (lihat Bagian 5.8 dan 9.3).
- Pemilik aplikasi dapat menonaktifkan / mengaktifkan tiap penyedia OCR dari Panel Pemilik → Kunci API OCR Server (toggle per penyedia; menonaktifkan Datalab membuat Gemini menjadi jalur pertama). Urutan default Datalab → Gemini → Vision tidak berubah, dan toggle ini tidak memengaruhi pengguna keluarga.
- Nama model Gemini tidak lagi dikunci di kode: setiap scan meminta daftar model dari Gemini (ListModels), memilih model yang mendukung generateContent (flash-lite didahulukan, lalu flash, versi terbaru didahulukan); bila satu nama model mengembalikan 404, dicoba nama berikutnya. Nama model yang dipakai dicatat di log server pada setiap percobaan.
- Gate kuota scan (Bagian 5.12) diperiksa **sebelum** panggilan OCR dan sebelum foto disimpan, sehingga scan yang ditolak gate tidak menghabiskan kuota penyedia pemilik.
- Hasil OCR diurai menjadi tiga field saja per tamu: **Nama, Alamat, dan Nominal**.
- Setiap hasil dilengkapi skor kepercayaan (confidence score). Baris dengan skor rendah ditandai agar pengguna memeriksanya lebih teliti.
- Foto yang buram, miring, atau terlalu gelap terdeteksi kualitasnya dan pengguna diminta memfoto ulang sebelum proses dilanjutkan, bila kualitasnya di bawah ambang minimum.

### 5.3 Preview hasil scan dan konfirmasi pengguna

Data hasil scan tidak pernah langsung tersimpan sebagai data final. Alurnya wajib melewati tahap preview:

1. Aplikasi menampilkan foto asli dan tabel hasil scan berdampingan.
2. Pengguna dapat mengedit setiap sel Nama, Alamat, dan Nominal langsung di tabel.
3. Pengguna dapat menambah baris yang terlewat OCR dan menghapus baris yang salah atau ganda.
4. Nominal ditampilkan dalam format Rupiah dan divalidasi sebagai angka; teks nominal yang tidak terbaca jelas ditandai kosong, bukan ditebak oleh sistem.
5. Pengguna menekan tombol konfirmasi untuk menyimpan. Sebelum konfirmasi, data berstatus draf dan tidak masuk ke pencarian maupun rangkuman.

Draf hasil scan tersimpan di server dan dapat dibuka kembali dari detail acara atau dashboard lewat "Lanjutkan periksa" — pengguna tidak kehilangan hasil scan bila menutup halaman preview. Membaca ulang draf dari foto tersimpan ("Baca ulang") tidak menambah hitungan kuota scan (Bagian 5.12), tetapi tetap memakai layanan OCR; teks di aplikasi menyatakan hal ini secara jujur.

Pindai Foto dan Tambah Manual dibuka sebagai **popup** (lembar bawah di ponsel, modal di desktop), bukan panel di bawah halaman — tombol "×" dan backdrop menutup popup dengan alur yang sama seperti tombol Tutup di dalam panel, sehingga draf tidak hilang tanpa sengaja. Bila pengguna belum memiliki acara, tombol masuk tidak dinonaktifkan: sebagai gantinya tampil popup "Belum ada acara" dengan tombol Buat Acara.

### 5.4 Tambah data manual — untuk pemberian lewat transfer bank

Di samping scan foto, pengguna dapat menambahkan data tamu satu per satu lewat formulir Tambah Data Manual. Menu ini tersedia di dalam setiap acara, sejajar dengan menu Pindai Foto, dan tidak membutuhkan API key OCR apa pun.

Jalur manual ini ditujukan untuk pemberian yang tidak tercatat di buku tamu fisik, terutama pemberian yang dikirim lewat transfer bank, sehingga tidak ada amplop dan tidak ada baris tulisan tangan yang bisa dipindai. Untuk transfer bank, pengguna **cukup mengetik manual** — tidak perlu mengunggah, menyimpan, atau memindai bukti transfer di aplikasi, karena bukti transfernya masuk ke bank.

Formulir entri manual berisi **hanya tiga field**, sama seperti hasil scan:

| Field | Wajib | Keterangan |
|---|---|---|
| Nama | Ya | Nama pemberi, sama seperti field Nama pada hasil scan |
| Alamat | Ya | Alamat pemberi, dipakai juga untuk pencocokan nama pintar |
| Nominal | Ya | Angka Rupiah, divalidasi sebagai angka seperti pada preview scan. Bila dikosongkan, disimpan sebagai **Rp 50.000** (keputusan produk 9 Desember 2026) |

Tidak ada kolom tambahan pada entri manual: **tidak ada penanda sumber** (buku tamu / undangan digital / transfer bank), **tidak ada nama bank, tidak ada tanggal khusus, dan tidak ada catatan / bukti**. Data manual dan data hasil scan tidak dibedakan dengan penanda apa pun.

Aturan untuk data manual:

- Sebelum disimpan, entri manual ditampilkan kembali untuk diperiksa, dan pengguna dapat membetulkan atau membatalkannya.
- **Nominal yang dikosongkan pada Tambah Manual disimpan sebagai Rp 50.000** — pengguna yang mengosongkan nominal tidak ditolak, dan nominal yang diisi dipakai apa adanya.
- **Nominal yang sudah masuk dapat diedit.** Sesudah tersimpan, pengguna dapat mengoreksi Nama, Alamat, dan terutama Nominal dari daftar tamu atau halaman detail orang, sesuai hak perannya (lihat Bagian 4.1): pemilik akun dapat mengedit data apa pun, anggota keluarga hanya dapat mengedit data yang dia input sendiri. Total rangkuman dihitung ulang otomatis setelah pengeditan.
- Data manual juga dapat dihapus, dengan aturan peran yang sama dan konfirmasi sebelum penghapusan; total rangkuman dihitung ulang setelah penghapusan.
- Saat entri manual disimpan, pencocokan nama pintar (Bagian 5.6) berjalan dengan cara yang sama seperti data hasil scan. Bila nama dan alamat mirip dengan data lama, pengguna diberi tahu dan memutuskan penautannya.
- Data manual yang sudah disimpan langsung masuk ke pencarian (Bagian 5.5) dan Menu Rangkuman (Bagian 5.7) dengan perlakuan yang sama persis seperti data hasil scan, tanpa pemisahan atau filter berdasarkan sumber.

### 5.5 Pencarian data tamu dan nominal

- **Pencarian hanya berjalan di dalam keluarga pengguna yang sedang aktif.** Hasil pencarian tidak pernah memuat data keluarga lain, meskipun nama atau alamatnya sama persis.
- Pencarian berdasarkan nama, alamat, atau gabungan keduanya.
- Pencarian berdasarkan nominal: kueri yang seluruhnya angka dicocokkan dengan nominal yang diberikan tamu (misalnya "50000" menemukan tamu yang memberi Rp 50.000). Teks bantuan dan placeholder pencarian menyebut ketiganya — nama, alamat, atau nominal.
- Pencarian bersifat tidak peka huruf besar/kecil dan tetap menemukan hasil meski ada perbedaan ejaan ringan, misalnya "Muhammad" dan "Mohamad".
- Hasil pencarian menampilkan nama, alamat, acara asal, tanggal acara, dan nominal per acara. Data hasil entri manual muncul dalam hasil pencarian yang sama seperti data hasil scan, tanpa penanda sumber.
- Pengguna dapat memfilter hasil berdasarkan acara, jenis acara, dan rentang tanggal.
- Dari hasil pencarian, pengguna dapat membuka detail satu orang untuk melihat seluruh riwayatnya.

### 5.6 Pencocokan nama pintar (smart matching)

Fitur ini berjalan setiap kali data baru akan disimpan, baik dari hasil scan maupun input manual:

- Sistem membandingkan Nama dan Alamat data baru dengan seluruh data tamu yang sudah ada **di dalam keluarga yang sama saja**. Data keluarga lain tidak pernah dibandingkan, tidak pernah ditampilkan sebagai kandidat, dan tidak pernah memicu peringatan — meskipun nama dan alamatnya identik.
- Jika ditemukan kecocokan kuat atau kemungkinan cocok, pengguna diberi tahu sebelum penyimpanan selesai, misalnya: "Nama ini mirip dengan data yang sudah ada: Bapak A — Jl. Melati No. 10, pernah memberi Rp100.000 di acara Khitanan 2025. Apakah ini orang yang sama?"
- Pengguna memilih salah satu: tautkan ke orang yang sama, simpan sebagai orang baru, atau abaikan baris tersebut.
- Sistem tidak pernah menggabungkan dua data secara otomatis. Keputusan akhir selalu di tangan pengguna.
- Cara kerja dan ambang skor pencocokan dirinci pada Bagian 10.

### 5.7 Menu rangkuman acara

Menu Rangkuman menampilkan rekap gabungan seluruh acara **di dalam satu keluarga**. Total tidak pernah mencampurkan acara atau nominal dari keluarga lain:

- Daftar per orang berisi total nominal dari semua acara, jumlah acara yang dihadiri, dan rincian per acara.
- Contoh tampilan rincian: Bapak A — Khitanan (2025): Rp100.000; Pernikahan (2026): Rp100.000; **Total: Rp200.000**.
- Rangkuman per acara berisi jumlah tamu, total nominal acara tersebut, rata-rata nominal, serta nominal tertinggi dan terendah.
- Data entri manual ikut terhitung penuh dalam rangkuman, sama seperti data hasil scan, tanpa rincian atau pemisahan berdasarkan sumber.
- Pengguna dapat mengurutkan rangkuman berdasarkan total nominal terbesar, nama, atau kehadiran terbanyak.
- Rangkuman selalu dihitung dari data yang sudah dikonfirmasi dan data manual yang sudah disimpan; data draf hasil scan tidak ikut dihitung.

### 5.8 Pengaturan API key OCR — tergantung paket: gratis diatur sendiri, berbayar diaturkan pemilik server

Keputusan ini berlaku sejak MVP dan dibedakan berdasarkan paket pengguna (lihat Bagian 5.12):

- **Paket gratis: pengguna mengatur API key-nya sendiri** di dalam aplikasi, di menu Pengaturan akunnya sendiri, memakai akun penyedia miliknya sendiri.
- **Paket berbayar / premium: pemilik server yang mengaturkan API key-nya.** Pengguna berbayar tidak perlu mendaftar ke penyedia OCR dan tidak perlu mengisi API key apa pun — scan diproses memakai kredensial yang disediakan dan dikelola pemilik server, dan pemakaiannya dihitung dari kuota / paket berbayar pengguna tersebut.

Pengaturan key per akun pada tabel di bawah hanya berlaku untuk pengguna paket gratis (dan untuk pengguna berbayar yang secara sukarela memilih memakai key-nya sendiri sebagai opsi lanjutan, bila disediakan).

Untuk pengguna paket gratis, pengaturan ini berlaku untuk semua penyedia OCR berbasis API yang didukung:

| Penyedia | Peran | Yang diatur pengguna di Pengaturan |
|---|---|---|
| Datalab / Chandra API | Jalur utama | API key Datalab milik pengguna sendiri |
| Gemini AI Studio (Gemini API) | Cadangan | API key AI Studio milik pengguna sendiri |
| Google Cloud Vision | Opsi terakhir | API key Google Vision milik pengguna sendiri, bila pengguna memilih mengisinya |

Aturan yang berlaku untuk semua key di atas:

- Setiap pengguna memakai akun penyedia miliknya sendiri — akun Datalab, akun Google untuk AI Studio, dan akun Google Cloud untuk Vision. Kuota gratis dan batas pemakaian adalah milik akun tersebut, bukan kuota bersama aplikasi.
- Biaya pemakaian di luar kuota gratis, bila ada, ditagihkan ke akun penyedia masing-masing pengguna, bukan ke pemilik aplikasi.
- Setiap API key tersimpan **terenkripsi per akun**, ditampilkan dalam keadaan **tersamarkan (masked)** — misalnya hanya 4 karakter terakhir yang terlihat — dan tidak pernah ditampilkan utuh kembali setelah disimpan.
- API key satu pengguna tidak dapat dilihat, disalin, atau dipakai oleh pengguna lain. Aplikasi tidak pernah memakai API key satu pengguna untuk memproses scan pengguna lain.
- Pengguna dapat mengganti atau menghapus key-nya kapan saja dari menu Pengaturan. Saat key diganti, aplikasi memvalidasi key baru dengan panggilan uji ringan sebelum menyimpannya sebagai aktif.
- Pengguna dapat memilih penyedia utama di Pengaturan, dan mengaktifkan fallback otomatis: bila penyedia utama gagal atau kuotanya habis, aplikasi mencoba penyedia cadangan yang key-nya sudah diisi pengguna tersebut.
- **Jika pengguna paket gratis belum mengisi API key apa pun, atau semua key yang diisi tidak valid, fitur scan tidak dapat dijalankan untuk akun tersebut.** Aplikasi menampilkan pesan yang jelas dan panduan langkah-demi-langkah pengisian key di menu Pengaturan, beserta tawaran beralih ke paket berbayar agar key diaturkan oleh pemilik server. Aturan ini tidak berlaku untuk pengguna berbayar, yang scan-nya memakai kredensial dari pemilik server. **Input manual tetap dapat digunakan** tanpa API key apa pun, pada semua paket.
- Menu Pengaturan wajib menyediakan panduan singkat per penyedia: tautan ke halaman pembuatan key, langkah pembuatan, dan penjelasan kuota gratisnya, agar pengguna paket gratis dapat mengisinya tanpa keluar dari alur aplikasi.
- Untuk pengguna berbayar / premium, menu Pengaturan menampilkan status bahwa API key OCR diaturkan oleh pemilik server (CATETAMU), penyedia yang aktif, dan pemakaian halaman scan pada paketnya — tanpa menampilkan key milik pemilik server itu sendiri. Key milik pemilik server tidak pernah ditampilkan, disalin, atau diberikan kepada pengguna mana pun.

**Catatan keadaan saat ini (v1.10) — dibaca bersama Bagian 19:** model kunci per keluarga untuk pengguna gratis di atas adalah desain yang disepakati, tetapi **belum diimplementasikan**: formulir kunci OCR di Pengaturan keluarga saat ini disembunyikan karena penyimpanan kunci per keluarga selalu ditolak (403). Sampai model ini diimplementasikan, scan pengguna gratis memakai kunci server yang dikelola pemilik aplikasi, sama seperti pengguna berbayar. Tidak ada kunci pengguna yang disimpan, ditampilkan, atau dipakai lintas keluarga dalam keadaan ini.

### 5.9 Isolasi data antar keluarga (multi-tenant)

Aplikasi dirancang untuk dipakai banyak keluarga sekaligus. Setiap keluarga adalah **tenant terpisah**, dan isolasi antar tenant adalah syarat keras sejak MVP — bukan fitur tambahan di kemudian hari.

Aturan isolasi yang wajib berlaku di semua lapisan aplikasi:

- **Satu keluarga, satu ruang data.** Setiap Acara, Orang, Catatan Tamu, Hasil Scan, dan Kredensial OCR selalu memiliki `keluarga_id`. Tidak ada data tamu yang tidak terikat ke satu keluarga.
- **Tidak terlihat.** Daftar acara, daftar tamu, detail orang, foto buku tamu, dan rangkuman satu keluarga tidak pernah ditampilkan kepada keluarga lain — tidak di halaman mana pun, tidak di saran pencarian, dan tidak di pesan peringatan pencocokan.
- **Tidak dapat dicari.** Pencarian nama dan alamat (Bagian 5.5) hanya mengembalikan hasil dari keluarga pengguna yang sedang aktif.
- **Tidak dapat dicocokkan.** Pencocokan nama pintar (Bagian 5.6 dan 10) hanya membandingkan data di dalam keluarga yang sama. Nama dan alamat yang identik di keluarga lain diperlakukan seolah tidak ada.
- **Tidak dapat ditotalkan.** Menu Rangkuman (Bagian 5.7) hanya menotalkan acara dan nominal milik keluarga yang sama. Tidak ada total, rata-rata, atau statistik lintas keluarga yang dapat dilihat pengguna.
- **Akses mengikuti undangan per acara.** Anggota keluarga hanya dapat mengakses acara yang mengundangnya lewat tautan undangan acara tersebut (Bagian 5.14). Diundang ke satu acara tidak membuka acara lain milik keluarga yang sama. Acara yang dibuat sendiri oleh akun tersebut pada keluarganya sendiri adalah ruang data terpisah dan tidak tercampur dengan acara yang ia bantu sebagai anggota. Pemilik akun hanya melihat keluarganya sendiri. Bila satu akun diundang oleh lebih dari satu keluarga, aplikasi wajib meminta pengguna memilih keluarga aktif, dan seluruh tampilan, pencarian, pencocokan, dan rangkuman mengikuti keluarga aktif tersebut — data antar keluarga yang diikutinya tetap tidak tercampur.
- **Penolakan akses bersifat senyap dan aman.** Bila pengguna mencoba membuka data keluarga lain — misalnya dengan menebak atau mengubah ID acara / orang / catatan di alamat URL atau permintaan API — sistem menolak akses (tidak ditemukan / tidak berhak) tanpa membocorkan apakah data tersebut ada, dan tanpa menampilkan satu field pun dari data tersebut.
- **Ekspor mengikuti isolasi yang sama.** Ekspor Excel / CSV / PDF (FR-18) hanya berisi data keluarga pengguna yang sedang aktif.

### 5.10 Model layanan — pemilik server menawarkan aplikasi ke banyak keluarga

Aplikasi ini bukan aplikasi yang dipasang sendiri-sendiri oleh setiap keluarga. **Pemilik server menyediakan satu layanan terpusat**, dan banyak keluarga pengguna memakainya bersamaan sebagai tenant yang terisolasi (Bagian 5.9).

Pembagian perannya:

| Pihak | Yang dilakukan | Yang tidak dilakukan |
|---|---|---|
| **Pemilik server / pemilik aplikasi** | Menjalankan dan memelihara server dan aplikasi, membuka pendaftaran, menyediakan fitur-fitur pada PRD ini beserta pembaruannya, menyediakan template undangan digital global (Bagian 5.11), menjaga ketersediaan, pencadangan, dan keamanan platform, serta menonaktifkan akun yang menyalahgunakan layanan. Mengatur paket gratis dan berbayar secara dinamis lewat panel pengaturan pemilik (Bagian 5.15) dan memverifikasi manual pembayaran via transfer bank | Tidak melihat, memakai, mencocokkan, atau menotalkan isi data acara, tamu, nominal, foto, dan rangkuman milik keluarga pengguna melalui aplikasi; tidak mencampurkan data antar keluarga untuk keperluan apa pun; tidak menghapus data pengguna hanya karena masa berlaku paketnya habis |
| **Keluarga pengguna** | Mendaftar, membuat Keluarga (tenant) miliknya, mengundang anggota keluarga per acara lewat tautan undangan (Bagian 5.14), mengatur API key OCR miliknya sendiri bila pada paket gratis — atau memakai key yang diaturkan pemilik server bila pada paket berbayar (Bagian 5.8) — dan memakai fitur sesuai peran akunnya di keluarga tersebut | Tidak mengakses keluarga lain, dan tidak mengelola server atau keluarga pengguna lain |

Ketentuan layanan yang mengikuti model ini:

- Pendaftaran bersifat mandiri: keluarga pengguna mendaftar dan langsung menjadi tenant baru dengan data kosong, tanpa perlu pemasangan atau persetujuan manual dari pemilik server untuk mulai memakai fitur dasar.
- Fitur yang ditawarkan pemilik server adalah fitur yang sama untuk semua keluarga: manajemen acara, scan buku tamu tulisan tangan, tambah data manual, pencarian, pencocokan nama pintar, dan rangkuman — dan undangan digital (Bagian 5.11, Versi 2.0). Perbedaan antar keluarga hanya pada datanya, bukan pada akses ke data keluarga lain.
- Panel atau alat operasional pemilik server, bila ada, hanya menampilkan metadata layanan yang diperlukan untuk menjalankan layanan — misalnya jumlah keluarga terdaftar, status akun, dan pemakaian penyimpanan secara agregat — **tanpa isi Nama, Alamat, Nominal, foto, atau rangkuman keluarga mana pun**. Kebutuhan dukungan teknis yang mengharuskan melihat data pengguna hanya boleh dilakukan atas persetujuan pemilik akun keluarga tersebut, untuk keluarga itu saja, dan dicatat.
- Panel pengaturan pemilik aplikasi (Bagian 5.15) dan fasilitas pemilik aplikasi (Bagian 5.16) adalah bagian dari alat operasional tersebut. Cakupannya dibatasi pada pengaturan layanan dan langganan (definisi paket, harga, masa berlaku, batas gratis, fitur premium, rekening tujuan transfer, dan antrean verifikasi pembayaran), dashboard dan laporan metadata layanan, pengelolaan akun dan status paket, pengelolaan API key server dan batas pemakaiannya per keluarga, tindakan paket manual, pengumuman, dan tiket bantuan. Panel dan fasilitas ini tidak membuka akses ke isi data keluarga mana pun; satu-satunya pengecualian adalah akses dukungan pada Bagian 5.16.7 yang wajib atas persetujuan pemilik akun keluarga tersebut, terbatas pada keluarga itu, terbatas waktunya, dan dicatat.
- Pemilik server bertanggung jawab atas pencadangan platform secara berkala (Bagian 11), tetapi pencadangan tidak mengubah isolasi: data hasil pemulihan tetap kembali hanya ke keluarga pemiliknya.
- Skema biaya / langganan layanan mengikuti Bagian 5.12 dan 5.15: ada paket gratis dan paket berbayar / premium, dan nilai-nilainya diatur secara dinamis oleh pemilik aplikasi lewat panel pengaturan. Pembedanya adalah batas pemakaian (terutama jumlah halaman scan buku tamu), siapa yang menyediakan API key OCR, masa berlaku paket, dan — pada Versi 2.0 — tingkat fitur undangan digital. Pembedanya **bukan** akses ke data keluarga lain: isolasi antar keluarga berlaku sama pada semua paket.

### 5.11 Undangan digital — Versi 2.0 (sudah live)

Undangan digital adalah **Versi 2.0, yang sudah dibangun dan live** (bukan lagi pengembangan lanjutan). Tujuannya menutup sisi sebelum acara yang selama ini di luar aplikasi: pengguna tidak hanya mencatat siapa yang datang dan memberi setelah acara, tetapi juga dapat mengundang tamu secara digital sebelum acara — dan kedua sisi itu terhubung.

Ruang lingkup:

- **Template undangan.** Pemilik server menyediakan kumpulan template undangan digital di dalam aplikasi. Pengguna memilih template, lalu mengisi dan menyesuaikan isi pokoknya: nama pengundang / yang berhajat, nama acara, tanggal dan waktu, lokasi beserta tautan peta, dan foto bila diinginkan. Template bersifat global dari pemilik server; isi yang diisi pengguna adalah milik keluarganya.
- **Tautan undangan langsung.** Setiap undangan menghasilkan satu tautan langsung **`https://catetamu.galaxynet.my.id/u/<KODE>`** yang dibuka tamu tanpa mengetik kode apa pun — tidak ada formulir entri kode di situs. Untuk tamu yang sudah terdaftar namanya, tautan dapat dipersonalisasi per tamu sehingga halaman undangan menyapa nama tamu tersebut. Kode mengikuti judul acara: sampai dua kata bermakna dari judul (kata umum seperti TASYAKURAN / SYUKURAN / ACARA / MUHAMMAD dilewati), maksimal 20 karakter, ditambah 4 karakter acak yang mudah dibaca — contoh: "Tasyakuran Khitan Muhammad Virza Farzani" → `KHITAN-VIRZA-XXXX`. Awalan kode dibekukan saat dibuat, sehingga mengganti nama acara tidak merusak tautan yang sudah beredar; judul kosong / hanya simbol memakai kode acak 8 karakter. Tautan lama `#u=<KODE>` tetap berfungsi. Tautan dapat dinonaktifkan oleh pengguna, dan hanya menampilkan isi undangan — tidak pernah menampilkan nominal, riwayat pemberian, atau data buku tamu. Token tautan disimpan ter-hash.
- **Kirim lewat WhatsApp.** Pengguna membagikan tautan undangan lewat WhatsApp dari dalam aplikasi — aplikasi menyiapkan pesan dan tautan, pengguna memilih penerima dan mengirimkannya dari akun WhatsApp-nya sendiri. Aplikasi tidak mengirim pesan massal atas nama pengguna tanpa tindakannya.
- **Daftar tamu undangan.** Tamu yang dibuatkan undangan masuk ke **daftar tamu undangan** pada acara tersebut, di dalam keluarga pengguna. Daftar ini dapat dibuat dengan mengetik nama dan alamat tamu, atau dengan mengambil tamu dari data Orang yang sudah ada di keluarga yang sama — sehingga riwayat pemberian tamu lama terlihat oleh pengguna saat menyusun undangan, hanya di dalam keluarganya.
- **Tempel daftar tamu.** Daftar tamu dapat ditempel sekaligus dari teks — satu tamu per baris, format "Nama — Alamat", "Nama, Alamat", nama saja, atau tempelan kolom dari Excel — lewat jalur tambah yang sama seperti "+ Tamu" (kuota undangan dan token per tamu tetap berlaku; baris yang tidak dapat dibaca dilaporkan, bukan ditebak).
- **Tanpa login untuk tamu.** Undangan digital adalah undangan acara **untuk tamu**: tamu membuka tautan dan melihat isi undangan **tanpa perlu masuk (login), tanpa perlu mendaftar, dan tanpa perlu memiliki akun CATETAMU**. Tautan undangan itu sendiri adalah aksesnya. Hanya pihak pengundang (pengguna CATETAMU) yang perlu login.
- **RSVP / konfirmasi kehadiran.** Tamu yang membuka tautan — tetap tanpa login — dapat memberi konfirmasi kehadiran: hadir, tidak hadir, atau belum pasti, beserta jumlah orang yang ikut bila diisi. Jawaban RSVP tercatat pada daftar tamu undangan dan dapat dilihat serta diubah pengguna, dan tamu dapat memperbarui jawabannya lewat tautan yang sama, juga tanpa login. Jawaban tamu juga tersimpan di perangkat tamu itu sendiri, sehingga membuka kembali tautan umum menampilkan jawaban tersimpannya beserta tombol "Ubah jawaban". Guard anti-timpa berlaku: jawaban lewat tautan umum hanya memperbarui baris dengan nama dan alamat yang persis sama; nama yang mirip tetapi berbeda orang tidak menimpa jawaban orang lain; tamu baru dari tautan umum dibatasi 20 per undangan.

Keterhubungan dengan buku tamu dan nominal setelah acara:

- Daftar tamu undangan adalah daftar yang **diharapkan** datang; ia bukan Catatan Tamu dan tidak menciptakan nominal apa pun. RSVP tidak mengubah rangkuman.
- Setelah acara, pencatatan tetap berjalan seperti MVP: scan foto buku tamu atau tambah data manual menghasilkan Catatan Tamu berisi Nama, Alamat, dan Nominal.
- Saat Catatan Tamu disimpan, pencocokan nama pintar (Bagian 5.6) juga membandingkan dengan daftar tamu undangan **pada acara dan keluarga yang sama**, sehingga pengguna dapat menautkan pemberian ke tamu undangan yang bersangkutan dan melihat status RSVP-nya di samping catatan kehadirannya.
- Tamu undangan yang tidak hadir atau tidak tercatat memberi tidak otomatis dibuatkan Catatan Tamu. Tamu yang datang tanpa undangan digital tetap dicatat lewat scan atau manual seperti biasa.

Isolasi dan batas ruang lingkup:

- Undangan, template yang sudah diisi, daftar tamu undangan, tautan, dan RSVP semuanya memiliki `keluarga_id` dan mengikuti isolasi Bagian 5.9. Halaman undangan publik dari satu keluarga tidak membuka akses ke data keluarga mana pun, termasuk keluarga pemilik undangan itu sendiri selain isi undangan yang memang dibagikan.
- Di luar ruang lingkup tahap ini: pembayaran atau amplop digital / transfer di dalam undangan, penjualan template berbayar di dalam aplikasi, dan pengiriman undangan massal otomatis oleh server. Hal-hal tersebut memerlukan keputusan produk terpisah.

### 5.12 Harga dan langganan — gratis dan premium

CATETAMU ditawarkan dengan opsi **gratis dan berbayar / premium**. Semua nilai pada bagian ini — batas gratis, harga, masa berlaku, dan fitur premium — **tidak dikunci di dalam kode**: nilai tersebut dibaca dari panel pengaturan pemilik aplikasi (Bagian 5.15), sehingga pemilik dapat mengubahnya kapan saja secara dinamis. Angka yang tertulis di PRD ini adalah nilai awal, bukan nilai permanen. Kerangka paketnya:

| Aspek | Gratis | Berbayar / Premium |
|---|---|---|
| Scan buku tamu | Gratis **1.000 halaman scan per keluarga, seumur hidup** (bukan per bulan, bukan per acara) — batas diatur pemilik di panel pengaturan dan dapat diubah kapan saja tanpa mengubah kode. Setelah batas gratis terlampaui, scan berikutnya memerlukan paket berbayar yang aktif untuk acara tersebut. Gate menolak **sebelum** panggilan OCR, sehingga scan yang ditolak tidak menghabiskan kuota penyedia. Baca ulang draf tidak menambah hitungan kuota (tetapi tetap memakai layanan OCR); membuang draf **mengembalikan** kuota; scan yang gagal, duplikat, atau bukan gambar tidak dihitung. Pesan kuota habis dilengkapi tombol **"Lihat Paket"** yang membuka seksi Paket Berbayar, dan teks pemakaian memakai kata "(total)" agar jelas 1.000 adalah total seumur hidup | Halaman scan di luar batas gratis, sesuai kuota paket berbayar yang dipilih |
| API key OCR | **Pengguna mengatur sendiri** key-nya di Pengaturan (Bagian 5.8), memakai akun dan kuota penyedia miliknya sendiri | **Pemilik server yang mengaturkan** — pengguna tidak perlu mengisi key apa pun; scan memakai kredensial yang disediakan pemilik server |
| Tambah data manual, pencarian, pencocokan, rangkuman | Tersedia | Tersedia |
| Undangan digital (Versi 2.0) | Ada opsi **gratis** dengan fitur / template dasar | Ada opsi **premium** dengan fitur / template yang lebih lengkap — rincian pembeda gratis dan premium untuk undangan ditetapkan saat Versi 2.0 dirancang |

**Jenis masa berlaku paket berbayar bersifat dinamis** — pemilik mengatur jenis dan lamanya dari panel pengaturan (Bagian 5.15), karena kebutuhan pengguna tidak sama:

| Jenis paket berbayar | Untuk siapa | Cara masa berlaku bekerja |
|---|---|---|
| **Sekali pakai per acara** | Pengguna yang acaranya hanya dipakai satu kali | Paket terikat ke **satu acara tertentu** dan berlaku untuk acara tersebut sesuai batas / jangka yang diatur pemilik (misalnya sampai acara selesai atau sejumlah hari setelah acara). Setelah itu paket acara tersebut berakhir, tetapi data acaranya tetap tersimpan |
| **Bulanan** | Pengguna dengan acara berkala dalam waktu dekat | Berlaku selama jumlah bulan yang diatur pemilik (nilai awal: 1 bulan) sejak pembayaran terverifikasi, untuk seluruh acara keluarga tersebut dalam masa itu |
| **1 tahun** | Pengguna yang berlangganan jangka panjang | Berlaku selama 1 tahun (atau jumlah bulan / hari yang diatur pemilik) sejak pembayaran terverifikasi. **Setelah 1 tahun habis, data pengguna tetap tersimpan dan tidak terhapus** — lihat aturan retensi data di bawah |

Aturan yang mengikuti kerangka ini:

- Penghitung halaman scan berjalan per keluarga (tenant), dihitung dari seluruh hasil scan keluarga tersebut tanpa filter waktu — karena batas 1.000 adalah **total seumur hidup**, bukan bulanan dan bukan per acara — dan ditampilkan di Pengaturan / Dashboard ("X dari 1.000 halaman gratis (total)"), agar pengguna tahu sisa halaman gratisnya sebelum batas tercapai. Aplikasi memberi peringatan saat mendekati batas. Anggota keluarga yang memindai di acara keluarga lain memakai kuota keluarga pemilik acara tersebut.
- Bila batas gratis terlampaui, scan baru tidak diproses sampai pengguna beralih ke paket berbayar. Data yang sudah tersimpan tetap dapat dicari, diedit, dirangkum, dan diekspor — batas berbayar hanya berlaku untuk scan baru, bukan untuk data yang sudah ada.
- Cakupan paket pada gate scan: paket Bulanan dan 1 Tahun bersifat global (berlaku untuk semua acara keluarga selama aktif); paket Sekali Pakai hanya membuka gate untuk acara yang terikat padanya. Persetujuan pembelian menolak permohonan yang harganya masih kosong (null) — keluarga yang permohonannya diajukan saat harga belum diatur harus mengajukan ulang setelah harga diatur.
- Beralih dari gratis ke berbayar tidak mengubah data, peran, atau isolasi keluarga tersebut. Setelah berbayar aktif, API key dari pemilik server berlaku dan key pribadi pengguna (bila pernah diisi) berhenti dipakai, kecuali pengguna memilih tetap memakai key-nya sendiri.
- **Cara pembayaran paket adalah transfer bank, dengan verifikasi manual oleh pemilik aplikasi** (rincian alur pada Bagian 5.15). Tidak ada gerbang pembayaran otomatis pada tahap ini.
- **Harga rupiah per paket tidak dikunci di PRD ini dan tidak dikunci di kode:** harga diatur dan dapat diubah pemilik lewat panel pengaturan (Bagian 5.15). Harga yang berlaku untuk satu pembelian adalah harga yang tampil saat pengguna memilih paket tersebut.
- **Data tidak terhapus saat paket habis — untuk semua jenis paket, termasuk langganan 1 tahun.** Berakhirnya masa berlaku hanya menghentikan akses premium (misalnya scan di luar batas gratis, API key yang diaturkan pemilik server, dan fitur premium lain yang diatur pemilik). Acara, Catatan Tamu, Orang, rangkuman, dan hasil ekspor tetap ada: pengguna yang paketnya habis tetap dapat **melihat, mencari, dan mengekspor** seluruh datanya, dan dapat **mengaktifkan kembali** paketnya dengan berlangganan lagi — data lama langsung terhubung kembali tanpa dimasukkan ulang. Penghapusan data hanya terjadi bila pengguna sendiri yang menghapusnya, atau sesuai kebijakan penghapusan akun yang terpisah — tidak pernah otomatis hanya karena paket berakhir.

### 5.13 Ekspor dan cadangan data keluarga

Setiap keluarga **boleh mengunduh / mengekspor datanya sendiri** dari CATETAMU, sebagai cadangan dan sebagai bahan laporan keluarga:

- Format ekspor: **Excel (.xlsx) dan PDF**. Ekspor Excel / CSV yang sudah ada pada FR-18 tetap didukung; PDF dipakai untuk laporan yang siap dibagikan / dicetak.
- Isi ekspor dapat dipilih per acara atau untuk seluruh acara keluarga tersebut: daftar Catatan Tamu (Nama, Alamat, Nominal) per acara, dan Menu Rangkuman per orang beserta total antar acaranya.
- Ekspor hanya dapat dilakukan oleh pemilik akun untuk seluruh data keluarganya. Anggota keluarga hanya dapat mengekspor data acara yang ia diundang untuk membantunya (Bagian 5.14), bila pemilik mengizinkannya.
- Ekspor mengikuti isolasi Bagian 5.9 secara penuh: berkas ekspor hanya berisi data keluarga yang sedang aktif — dan untuk anggota, hanya acara yang diundangnya — dan tidak pernah memuat data keluarga lain.
- Ekspor adalah hak atas data sendiri, bukan fitur berbayar yang dikunci: keluarga pada paket gratis tetap dapat mengekspor datanya.

### 5.14 Undangan anggota keluarga — lewat tautan, per acara

Anggota keluarga tidak ditambahkan dengan memasukkan email secara manual oleh pemilik. Alurnya adalah **tautan undangan**, dan **undangannya berlaku per acara**:

1. Pemilik akun membuka acara yang ingin dibantu, memilih **Undang Anggota Keluarga**, lalu aplikasi membuat **tautan undangan khusus untuk acara tersebut**. Tautan dapat dibagikan lewat WhatsApp atau cara lain, dan dapat dinonaktifkan / dibuat ulang oleh pemilik kapan saja.
2. Calon anggota membuka tautan tersebut. Bila belum masuk, ia diminta **login** terlebih dahulu — atau mendaftar bila belum memiliki akun CATETAMU. Membuka tautan saja, sebelum login dan sebelum menekan Gabung, tidak membuka data apa pun.
3. Setelah login, calon anggota menerima **notifikasi di dalam aplikasi**: *"Anda terundang sebagai anggota keluarga A untuk acara [nama acara]"*, dengan pilihan **Gabung** dan **Tolak**.
4. Setelah menekan **Gabung**, data acara keluarga A tersebut tampil untuknya: ia dapat melihat acara itu, menambah data (scan maupun manual), mencari, dan melihat rangkumannya — dengan batas peran anggota: ia hanya dapat mengubah dan menghapus data yang dia input sendiri (Bagian 4.1).
5. **Undangan bersifat per acara.** Diundang ke satu acara keluarga A tidak membuka acara lain milik keluarga A. Untuk membantu acara lain, ia memerlukan tautan undangan untuk acara tersebut.
6. **Acara sendiri tetap terpisah.** Anggota keluarga A tersebut tetap dapat membuat acara sendiri pada keluarganya sendiri dengan akun yang sama. Acara miliknya sendiri dan acara keluarga A yang ia bantu adalah ruang data yang terpisah penuh — tidak tercampur dalam daftar (ditandai dengan jelas mana milik sendiri dan mana yang dibantu), pencarian, pencocokan, maupun rangkuman.
7. Pemilik acara dapat mencabut akses anggota untuk acara tersebut kapan saja; setelah dicabut, acara itu tidak lagi tampil untuk anggota tersebut, sedangkan data yang sudah ia input tetap tersimpan pada acara pemiliknya.
8. Token undangan acara disimpan ter-hash dan **kedaluwarsa 30 hari** setelah dibuat; tautan yang kedaluwarsa tidak dapat dipakai bergabung.

### 5.15 Pengaturan paket dinamis oleh pemilik aplikasi — pembayaran transfer dan retensi data

Bagian ini menjawab kebutuhan pemilik aplikasi agar bagian gratis dan berbayar **dapat diatur secara dinamis**, tanpa menunggu perubahan kode atau rilis ulang setiap kali harga, batas, atau masa berlaku berubah.

#### 5.15.1 Panel pengaturan pemilik aplikasi

Pemilik aplikasi memiliki satu panel pengaturan khusus pemilik (hanya dapat diakses akun pemilik aplikasi / pemilik server, bukan pemilik akun keluarga dan bukan anggota keluarga) untuk mengatur hal-hal berikut:

| Pengaturan | Yang dapat diubah pemilik |
|---|---|
| Batas gratis scan | Jumlah halaman scan gratis per keluarga (nilai awal 1.000 halaman), dan apakah batas dihitung per keluarga, per acara, atau per periode — sesuai pilihan yang disediakan panel |
| Definisi paket berbayar | Nama paket, jenis masa berlaku (sekali pakai per acara / bulanan / 1 tahun / jangka lain yang diatur pemilik), dan acara / cakupan paketnya |
| Harga paket | Harga rupiah setiap paket, dapat diubah kapan saja; harga baru berlaku untuk pembelian berikutnya |
| Masa berlaku paket | Lama berlaku setiap paket dalam hari / bulan / tahun, termasuk masa berlaku paket sekali pakai per acara setelah acara berlangsung |
| Kuota dan fitur premium | Kuota halaman scan pada paket berbayar, fitur mana saja yang termasuk premium (misalnya scan di luar batas gratis, API key OCR yang diaturkan pemilik server, dan — pada Versi 2.0 — fitur premium undangan digital), dan fitur mana yang tetap tersedia gratis |
| Rekening pembayaran | Nama bank, nomor rekening, dan nama pemilik rekening tujuan transfer, beserta teks instruksi pembayaran yang tampil untuk pengguna |
| Status penjualan paket | Paket dapat diaktifkan / dinonaktifkan dari penawaran tanpa menghapus paket yang sudah dibeli pengguna |

Aturan panel pengaturan:

- Perubahan pengaturan **langsung tersimpan sebagai data pengaturan layanan** dan halaman paket / harga yang dilihat pengguna menampilkan nilai terbaru. Mengubah batas, harga, masa berlaku, atau fitur premium **tidak memerlukan perubahan kode, pembangunan ulang, atau rilis ulang aplikasi**.
- Perubahan harga dan masa berlaku **tidak mengubah paket yang sudah aktif secara surut**: pengguna yang sudah membayar memakai harga dan masa berlaku saat pembeliannya terverifikasi, sampai masa berlakunya sendiri habis. Perubahan batas gratis dan daftar fitur premium yang berlaku untuk paket aktif mengikuti kebijakan yang dipilih pemilik di panel dan dicatat di riwayat pengaturan.
- Setiap perubahan pengaturan dicatat (siapa yang mengubah, kapan, nilai lama dan nilai baru) agar dapat ditelusuri bila ada keluhan pengguna.
- Panel ini hanya mengatur layanan dan langganan. Panel ini **tidak** menampilkan atau membuka isi data acara, tamu, nominal, foto, atau rangkuman keluarga mana pun (lihat Bagian 5.10 dan FR-37).

#### 5.15.2 Pembayaran via transfer bank dan verifikasi manual

Cara pembayaran paket berbayar adalah **transfer bank**, tanpa gerbang pembayaran otomatis pada tahap ini:

1. Pengguna memilih paket pada halaman paket — harga, masa berlaku, dan cakupannya adalah nilai terbaru dari panel pengaturan pemilik.
2. Aplikasi menampilkan instruksi pembayaran: bank tujuan, nomor rekening, nama pemilik rekening, dan jumlah yang harus ditransfer, beserta keterangan / kode pembayaran bila pemilik mengaturnya agar transfer mudah dikenali.
3. Pengguna melakukan transfer dari bank / aplikasi perbankannya sendiri, di luar CATETAMU.
4. Pengguna kembali ke aplikasi dan menandai pembayaran tersebut sebagai **sudah ditransfer**. Status pembeliannya menjadi *menunggu verifikasi*.
5. Pemilik aplikasi membuka antrean verifikasi di panel pemilik, memeriksa apakah dana benar-benar masuk di rekening tujuan (mutasi bank / pemberitahuan bank milik pemilik), lalu memilih **Verifikasi / Setujui** atau **Tolak**.
6. Bila disetujui, paket langsung aktif: masa berlakunya dihitung sejak tanggal verifikasi (atau tanggal transfer, sesuai pengaturan pemilik), dan pengguna menerima pemberitahuan di dalam aplikasi bahwa paketnya aktif beserta tanggal berakhirnya.
7. Bila ditolak — misalnya dana tidak ditemukan atau jumlahnya tidak sesuai — paket tidak aktif, pengguna menerima pemberitahuan beserta alasannya, dan pengguna dapat menghubungi pemilik atau melakukan pembayaran ulang.

Catatan: verifikasi bersifat manual, sehingga aplikasi wajib menampilkan status *menunggu verifikasi* dengan jelas dan tidak menjanjikan aktivasi seketika. Bukti transfer yang mungkin ditunjukkan pengguna untuk membantu verifikasi adalah alat bantu verifikasi pembayaran paket — ini berbeda dari bukti transfer pemberian tamu pada Bagian 5.4, yang tetap tidak disimpan di aplikasi.

#### 5.15.3 Masa berlaku dinamis dan retensi data setelah paket habis

- Masa berlaku setiap paket dibaca dari pengaturan dinamis pemilik (Bagian 5.15.1), bukan dari nilai tetap di kode. Karena itu pemilik dapat misalnya membuat paket sekali pakai yang singkat untuk satu acara, paket bulanan, dan paket 1 tahun berdampingan, lalu mengubah lamanya sewaktu-waktu untuk pembelian berikutnya.
- Sistem menampilkan kepada pengguna: paket yang sedang aktif, tanggal mulai, tanggal berakhir, dan sisa masa berlaku, serta memberi peringatan menjelang berakhir.
- **Saat masa berlaku habis, yang berhenti hanyalah akses premium.** Status keluarga kembali seperti paket gratis / tanpa paket aktif untuk fitur premium, tetapi:
  - seluruh Acara, Orang, Catatan Tamu, dan rangkuman **tetap tersimpan dan tidak terhapus** — aturan ini berlaku untuk semua paket, dan ditegaskan khusus untuk **langganan 1 tahun**: habisnya tahun langganan bukan alasan penghapusan data;
  - pengguna tetap dapat **melihat, mencari, dan mengekspor** datanya (Bagian 5.13);
  - tambah data manual dan fitur gratis lain tetap berjalan sesuai pengaturan gratis yang berlaku.
- **Reaktivasi:** pengguna yang paketnya habis dapat membeli / berlangganan lagi dengan alur transfer dan verifikasi yang sama. Setelah terverifikasi, paket baru aktif dan seluruh data lama yang tersimpan langsung dapat dipakai kembali dengan akses premium — tanpa migrasi, tanpa impor ulang, dan tanpa kehilangan riwayat antar acara.
- Penghapusan data pengguna hanya terjadi atas tindakan pengguna sendiri atau kebijakan penghapusan akun yang terpisah dan dikomunikasikan dengan jelas — **tidak pernah sebagai akibat otomatis dari berakhirnya masa berlaku paket**.

### 5.16 Fasilitas pemilik aplikasi — dashboard, pengelolaan, laporan, dan dukungan

Bagian ini merinci tujuh fasilitas yang hanya dimiliki **pemilik aplikasi / pemilik server**. Tidak ada fasilitas pada bagian ini yang tersedia untuk pemilik akun keluarga atau anggota keluarga, dan tidak ada fasilitas pada bagian ini yang menampilkan atau membuka isi data acara, tamu, nominal, foto, atau rangkuman keluarga mana pun. Yang dikelola dan ditampilkan selalu **metadata layanan**: identitas akun, status akun dan paket, jumlah dan tanggal, pemakaian dalam angka, dan teks pengumuman / tiket yang ditulis pengguna sendiri untuk pemilik.

#### 5.16.1 Dashboard pemilik yang lengkap

Halaman pertama panel pemilik, menampilkan ringkasan layanan dalam satu layar:

| Kartu / bagian | Isi |
|---|---|
| Keluarga terdaftar | Jumlah keluarga (tenant) terdaftar, jumlah yang baru mendaftar pada periode berjalan, dan jumlah keluarga aktif |
| Paket | Jumlah paket aktif, jumlah paket yang hampir habis (menjelang tanggal berakhir sesuai ambang yang diatur pemilik), dan jumlah paket yang sudah berakhir |
| Pembayaran menunggu verifikasi | Jumlah pembayaran transfer berstatus *menunggu verifikasi* (Bagian 5.15.2), dengan tautan langsung ke antrean verifikasi |
| Scan bulan ini | Total halaman scan yang diproses pada bulan berjalan, dirinci per jalur: memakai key pemilik server (pengguna berbayar) dan memakai key pengguna sendiri (pengguna gratis) |
| Kuota OCR server | Pemakaian kuota OCR server pada periode berjalan terhadap kuota penyedia yang tersedia, sisa kuota, dan peringatan bila mendekati habis — **catatan v1.10: meter sisa kuota penyedia ini belum diimplementasikan** (pemakaian penyedia tidak terlacak, lihat Bagian 19); dashboard menampilkan total scan, bukan sisa kuota Datalab |

Aturan: semua angka adalah agregat layanan. Dashboard tidak menampilkan nama tamu, alamat, nominal, foto, isi scan, atau rangkuman keluarga mana pun, dan tidak ada tautan dari dashboard ke isi data keluarga.

#### 5.16.2 Kelola pengguna / keluarga

Pemilik dapat mengelola akun dan keluarga sebagai pelanggan layanan, tanpa melihat isi datanya:

- **Daftar keluarga dan akun:** nama keluarga, nama dan kontak pemilik akun, tanggal mendaftar, status akun (aktif / dinonaktifkan sementara), dan **status paket tiap keluarga** (paket aktif, jenis paket, tanggal berakhir, sisa halaman scan).
- **Nonaktifkan sementara:** pemilik dapat menonaktifkan sementara akun / keluarga yang menyalahgunakan layanan. Akun yang dinonaktifkan tidak dapat masuk dan tidak dapat memakai layanan selama penonaktifan, tetapi **datanya tidak dihapus** dan dapat diakses kembali setelah diaktifkan lagi. Alasan penonaktifan wajib dicatat.
- **Atur ulang akses:** pemilik dapat memicu pengaturan ulang akses akun (misalnya tautan atur ulang kata sandi / pencabutan sesi yang sedang masuk) untuk membantu pemilik akun yang terkunci dari akunnya, setelah identitasnya diverifikasi lewat saluran di luar aplikasi.
- **Aktifkan kembali:** pemilik dapat mengaktifkan kembali akun yang dinonaktifkan, dan tindakan ini dicatat.
- **Hapus keluarga (permanen):** pemilik dapat menghapus satu keluarga beserta seluruh datanya (acara, tamu, scan, undangan, tiket, langganan) lewat tombol Hapus di Kelola Pelanggan. Penghapusan bersifat owner-only dan memiliki pengaman: **Keluarga Utama (id 1) tidak dapat dihapus**; keluarga dengan paket aktif ditolak sampai paketnya dibatalkan; pemilik wajib mengetik nama keluarga persis seperti yang tampil dan mengisi alasan; penghapusan dijalankan sebagai satu batch atomik (tidak ada baris yatim), sesi keluarga tersebut dicabut, berkasnya dihapus, dan tindakan dicatat di log tindakan pemilik beserta jumlah data yang terhapus dan alasannya.
- Setiap tindakan pada bagian ini dicatat (siapa, kapan, keluarga / akun mana, tindakan apa, dan alasannya). Halaman kelola ini tidak menampilkan acara, tamu, nominal, foto, atau rangkuman keluarga yang dikelola.

#### 5.16.3 Kelola API key server

Khusus untuk kredensial OCR milik pemilik server yang dipakai pengguna berbayar (Bagian 5.8 dan 5.12):

- **Lihat pemakaian:** pemilik melihat pemakaian key Chandra dan key Gemini milik server — jumlah halaman / request per periode, dirinci **per keluarga dalam angka pemakaian saja** (bukan isi foto atau hasil scan), agar keluarga dengan pemakaian tidak wajar dapat dikenali.
- **Ganti key:** pemilik dapat mengganti (rotasi) key server kapan saja, terutama bila key diduga bocor. Key baru divalidasi dengan panggilan uji ringan sebelum aktif, key lama dinonaktifkan, dan penggantian dicatat. Key server tersimpan terenkripsi, tampil tersamarkan di panel pemilik, dan **tidak pernah ditampilkan kepada pengguna mana pun**. **Peringatan rotasi kunci pemilik:** kunci OCR dan kunci undangan disimpan terenkripsi AES-GCM dengan kunci enkripsi yang diturunkan dari secret server yang sama dengan kunci pemilik — karena itu **rotasi kunci pemilik memengaruhi dekripsi nilai terenkripsi tersebut**. Sebelum merotasi kunci pemilik, kembalikan dulu nilai lama (atau simpan ulang kunci OCR dan buat ulang tautan digital) agar nilai terenkripsi lama tetap dapat dibuka.
- **Batas pemakaian per keluarga:** pemilik menetapkan batas pemakaian key server per keluarga (misalnya halaman scan per hari / per bulan / per paket). Bila satu keluarga mencapai batasnya, scan keluarga tersebut dengan key server berhenti atau menunggu periode berikutnya — **tanpa memengaruhi kuota keluarga lain**. Batas ini berbeda dari batas halaman paket pada Bagian 5.12: batas paket menentukan hak berbayar keluarga tersebut, sedangkan batas per keluarga pada bagian ini melindungi kuota bersama server dari pemakaian berlebihan satu keluarga. **Catatan v1.10: batas per keluarga ini belum tersedia sebagai pengaturan pemilik yang berfungsi** (lihat Bagian 19); yang berlaku saat ini adalah batas halaman scan gratis per keluarga (Bagian 5.12) dan toggle penyedia di bawah.
- **Nonaktifkan / Aktifkan per penyedia:** pemilik dapat menonaktifkan satu penyedia OCR (Datalab, Gemini, atau Vision) dari seksi Kunci API OCR Server; rantai OCR melewati penyedia yang dinonaktifkan, termasuk key yang diatur lewat environment. Daftar penyedia nonaktif tersimpan sebagai pengaturan server dan bertahan setelah restart. Bila semua penyedia dinonaktifkan, scan gagal dengan pesan yang sama seperti bila tidak ada key.
- Bila kuota server secara keseluruhan menipis, dashboard pemilik (Bagian 5.16.1) memberi peringatan agar pemilik dapat menambah kuota atau mengganti key sebelum pengguna berbayar terganggu.

#### 5.16.4 Perpanjang / beri paket manual

Pemilik dapat melakukan tindakan paket secara manual, di luar alur pembelian dan verifikasi normal (Bagian 5.15.2):

| Tindakan manual | Penggunaan |
|---|---|
| Beri paket gratis percobaan | Memberi paket berbayar tanpa pembayaran untuk masa percobaan yang dipilih pemilik, misalnya untuk keluarga baru atau promosi |
| Perpanjang paket | Memperpanjang masa berlaku paket aktif / yang baru berakhir, misalnya karena pembayaran pengguna terlambat terverifikasi atau sebagai kompensasi gangguan layanan |
| Batalkan paket dan kembalikan dana | Membatalkan paket aktif, mencatat bahwa dana dikembalikan (refund) di luar aplikasi lewat transfer balik, beserta jumlah dan alasannya; setelah dibatalkan, akses premium berhenti tetapi data tetap tersimpan sesuai Bagian 5.15.3 |

Aturan: setiap tindakan manual wajib memilih keluarga sasaran, jenis / lama paket atau perpanjangan, dan alasan; sistem mencatat siapa yang melakukan, kapan, nilai sebelum dan sesudah, dan alasannya. Tindakan manual tidak mengubah isi data keluarga sasaran.

#### 5.16.5 Pengumuman ke pengguna

- Pemilik dapat membuat pengumuman di dalam aplikasi: judul, isi, tanggal mulai tampil, dan tanggal berhenti tampil (bila ada).
- Sasaran pengumuman dapat dipilih: **semua keluarga**, keluarga pada paket tertentu, atau keluarga tertentu.
- Pengguna melihat pengumuman sebagai pemberitahuan / banner di dalam aplikasi setelah masuk, dan dapat menutupnya setelah dibaca; sistem mencatat pengumuman mana yang sudah tampil.
- Penggunaan yang dimaksud: perubahan harga atau pengaturan paket, jadwal perawatan server, gangguan layanan, dan fitur baru.
- Pengumuman bersifat satu arah dari pemilik ke pengguna dan tidak memuat data keluarga mana pun; pertanyaan lanjutan dari pengguna disalurkan lewat tiket bantuan (Bagian 5.16.7), bukan balasan pengumuman.

#### 5.16.6 Laporan pemilik

Laporan hanya untuk pemilik, untuk memantau bisnis layanan:

| Laporan | Isi |
|---|---|
| Rekap pemasukan | Total pemasukan dari pembayaran transfer yang **terverifikasi** per periode (hari / bulan / tahun), dirinci per paket; pembayaran yang ditolak dan pengembalian dana (Bagian 5.16.4) ditampilkan terpisah agar total bersih jelas |
| Paket paling laku | Jumlah pembelian / aktivasi per definisi paket pada periode tersebut, termasuk paket manual dan paket sekali pakai per acara |
| Keluarga aktif per bulan | Jumlah keluarga yang aktif memakai layanan pada tiap bulan (misalnya masuk, membuat acara, atau melakukan scan / entri pada bulan tersebut), dan jumlah keluarga baru per bulan |

Aturan: laporan berisi angka rekap layanan dan keuangan pemilik saja. Laporan tidak berisi nama tamu, alamat, nominal pemberian, foto, atau rangkuman keluarga mana pun — nominal pada laporan adalah **harga paket yang dibayar pengguna ke pemilik**, bukan nominal pemberian tamu. Laporan dapat ditampilkan per periode dan diekspor untuk keperluan pembukuan pemilik.

#### 5.16.7 Bantuan / dukungan

- **Tiket bantuan:** pengguna (pemilik akun, dan anggota keluarga untuk masalah akunnya sendiri) dapat membuat tiket bantuan dari dalam aplikasi: judul, kategori (misalnya akun / akses, paket / pembayaran, scan / OCR, penggunaan fitur, lainnya), dan uraian masalah. Tiket masuk ke antrean bantuan di panel pemilik.
- **Balasan pemilik:** pemilik membaca dan membalas tiket, mengubah statusnya (baru / sedang ditangani / menunggu balasan pengguna / selesai), dan pengguna melihat balasan di dalam aplikasi pada tiketnya sendiri. Tiket satu keluarga tidak dapat dilihat keluarga lain.
- **Aturan persetujuan melihat data — syarat keras:** secara bawaan, pemilik **tidak** melihat isi data keluarga pelapor saat menangani tiket; bantuan diberikan dari uraian pengguna dan metadata layanan. Bila penyelesaian masalah benar-benar membutuhkan melihat data keluarga tersebut, pemilik wajib **meminta persetujuan pemilik akun keluarga tersebut di dalam tiket**, dan pemilik akun dapat menyetujui atau menolak. Akses dukungan hanya berlaku bila disetujui, hanya untuk keluarga tersebut, hanya untuk keperluan tiket tersebut, dan hanya selama jangka waktu yang dinyatakan saat permintaan (setelah itu akses berakhir otomatis). Setiap akses dukungan yang disetujui dicatat: tiket terkait, siapa yang menyetujui, kapan, dan kapan akses berakhir. Penolakan persetujuan tidak mengurangi hak pengguna atas bantuan sebatas metadata dan uraiannya sendiri.
- Tiket dan balasannya tidak boleh dipakai untuk membuka data keluarga lain, dan isi tiket satu keluarga mengikuti isolasi Bagian 5.9.

## 6. Alur pengguna utama

1. Pengguna membuat acara baru atau membuka acara yang sudah ada.
2. Pengguna memilih menu Pindai Foto (dibuka sebagai popup; bila belum ada acara, tampil popup "Belum ada acara" dengan tombol Buat Acara — tombol Pindai Foto / Tambah Manual tidak pernah dinonaktifkan tanpa penjelasan), lalu memfoto atau mengunggah halaman buku tamu.
3. Aplikasi memeriksa kualitas foto, menjalankan OCR tulisan tangan, dan menampilkan preview hasil scan.
4. Pengguna mengoreksi tabel preview, lalu menekan tombol konfirmasi.
5. Sistem menjalankan pencocokan nama pintar. Jika ada kecocokan, pengguna memutuskan penautan data.
6. Data tersimpan, langsung dapat dicari, dan otomatis masuk ke Menu Rangkuman.

Alur tambah data manual bersifat sejajar dengan alur scan dan dapat dilakukan kapan saja di dalam acara yang sama:

1. Pengguna membuka acara, lalu memilih menu Tambah Data Manual.
2. Pengguna cukup mengetik Nama, Alamat, dan Nominal. Tidak ada kolom lain, tidak ada penanda sumber, dan tidak ada unggahan atau scan bukti transfer.
3. Aplikasi menampilkan kembali entri untuk diperiksa; pengguna dapat membetulkan atau membatalkannya sebelum menyimpan.
4. Sistem menjalankan pencocokan nama pintar. Jika ada kecocokan, pengguna memutuskan penautan data.
5. Data tersimpan, langsung dapat dicari, dan otomatis masuk ke Menu Rangkuman. Data yang sudah tersimpan tetap dapat dikoreksi — termasuk mengedit nominal yang sudah masuk — atau dihapus dari daftar tamu, sesuai hak peran pengedit: pemilik akun dapat mengedit data apa pun, anggota keluarga hanya data yang dia input sendiri.

Alur undangan anggota keluarga (Bagian 5.14) berjalan kapan saja pemilik membutuhkan bantuan:

1. Pemilik membuka acara, memilih Undang Anggota Keluarga, dan membagikan tautan undangan acara tersebut.
2. Calon anggota membuka tautan, login (atau mendaftar), dan menerima notifikasi "Anda terundang sebagai anggota keluarga A untuk acara tersebut".
3. Calon anggota menekan Gabung; data acara tersebut tampil untuknya dengan peran anggota. Acara miliknya sendiri — bila ia membuat acara pada keluarganya sendiri — tetap terpisah dan tidak tercampur dengan acara yang ia bantu.

Alur pembelian paket berbayar (Bagian 5.15) berjalan kapan saja pengguna membutuhkan akses premium:

1. Pengguna membuka halaman paket, memilih paket sekali pakai per acara, bulanan, atau 1 tahun — harga dan masa berlaku yang tampil adalah nilai terbaru dari panel pengaturan pemilik aplikasi.
2. Aplikasi menampilkan instruksi transfer bank; pengguna mentransfer dari banknya sendiri, lalu menandai pembayaran sebagai sudah ditransfer (status *menunggu verifikasi*).
3. Pemilik aplikasi memeriksa dana masuk di rekeningnya dan memverifikasi manual di panel pemilik; setelah disetujui, paket aktif dan tanggal berakhirnya tampil untuk pengguna.
4. Saat masa berlaku habis, akses premium berhenti, tetapi data tetap tersimpan dan tetap dapat dilihat, dicari, dan diekspor; pengguna dapat berlangganan lagi untuk mengaktifkan kembali paket atas data yang sama.

Alur pemilik aplikasi (Bagian 5.16) berjalan dari panel pemilik, terpisah dari alur keluarga pengguna:

1. Pemilik membuka dashboard pemilik untuk melihat jumlah keluarga, paket aktif / hampir habis, pembayaran menunggu verifikasi, total scan bulan ini, dan pemakaian kuota OCR server.
2. Bila diperlukan, pemilik mengelola keluarga / akun dan status paketnya, mengelola key server dan batas pemakaian per keluarga, melakukan tindakan paket manual, mengirim pengumuman, membuka laporan pemilik, atau membalas tiket bantuan — dengan aturan persetujuan pada Bagian 5.16.7 bila bantuan membutuhkan melihat data.

Alur pencarian bersifat terpisah dan dapat dilakukan kapan saja dari halaman utama: pengguna mengetik nama atau alamat, membuka detail orang, dan melihat total riwayat nominalnya.

Gerbang masuk tunggal: seluruh aplikasi berada di balik satu gerbang login di depan — pengguna masuk sekali (akun keluarga) atau membuka Panel Pemilik dengan kunci pemilik yang dikirim lewat body POST `/pemilik` (bukan lewat query URL), lalu semua menu yang relevan baginya terbuka tanpa kartu login per menu. Bila sesi berakhir, aplikasi menampilkan pesan "Sesi berakhir, silakan masuk lagi." dan mengarahkan ke halaman Masuk. Navigasi ponsel memakai pola "4 + Lainnya": keluarga melihat Beranda, Acara, tombol "+" di tengah, Cari, Lainnya; pemilik melihat Pemilik, Permohonan, Pelanggan, Paket, Lainnya. Menu yang tidak muat masuk ke lembar Lainnya (termasuk Rangkuman, Akun, Pengaturan, dan Tema untuk keluarga; Kunci API OCR, Template, Pengumuman, Laporan, Bantuan, Pengaturan Server, dan Tema untuk pemilik) — tidak ada menu yang hilang, dan tidak ada tombol tema mengambang. Aplikasi juga dapat dipasang sebagai PWA dari peramban ponsel (lihat Bagian 1).

Seluruh alur di atas berjalan di dalam keluarga pengguna yang sedang aktif. Tidak ada langkah dalam alur mana pun yang membaca, menampilkan, mencocokkan, atau menotalkan data keluarga lain (lihat Bagian 5.9).

Alur undangan digital (Versi 2.0, lihat Bagian 5.11) berjalan sebelum dan sesudah alur utama, tanpa mengubahnya:

1. Pengguna membuka acara, memilih template undangan yang disediakan pemilik server, mengisi detail acara, dan menyusun daftar tamu undangan.
2. Aplikasi menghasilkan tautan undangan; pengguna membagikannya lewat WhatsApp kepada tamu.
3. Tamu membuka tautan, melihat undangan, dan memberi RSVP — **tanpa login dan tanpa akun CATETAMU**, karena undangan ini adalah undangan acara untuk tamu; jawaban tercatat pada daftar tamu undangan acara tersebut.
4. Setelah acara, pengguna mencatat buku tamu lewat scan atau manual seperti alur utama; saat menyimpan, pencocokan nama pintar menautkan catatan ke tamu undangan pada acara yang sama bila cocok, dan nominal masuk ke rangkuman seperti biasa.

## 7. Kebutuhan fungsional

Prioritas menggunakan MoSCoW: Must have (wajib untuk MVP), Should have (penting, masuk setelah MVP stabil), Could have (pelengkap).

| ID | Kebutuhan | Prioritas |
|---|---|---|
| FR-01 | Pengguna dapat mendaftar, masuk, dan keluar akun; pendaftaran membuat satu Keluarga (tenant) baru, dan satu keluarga dapat terdiri dari pemilik akun dan beberapa akun anggota keluarga yang saling membantu input pada acara tertentu lewat undangan per acara (FR-43) | Must have |
| FR-02 | Pengguna dapat membuat, mengubah, menghapus acara | Must have |
| FR-03 | Pengguna dapat mengunggah foto buku tamu dari kamera atau galeri | Must have |
| FR-04 | Sistem menjalankan OCR yang mendukung tulisan tangan Bahasa Indonesia | Must have |
| FR-05 | Sistem mengurai hasil OCR menjadi Nama, Alamat, Nominal | Must have |
| FR-06 | Sistem menampilkan preview hasil scan berdampingan dengan foto asli | Must have |
| FR-07 | Pengguna dapat mengedit, menambah, dan menghapus baris pada preview | Must have |
| FR-08 | Data hanya tersimpan setelah pengguna menekan konfirmasi | Must have |
| FR-09 | Pengguna dapat menambah dan mengedit data tamu secara manual tanpa scan, lewat formulir Tambah Data Manual di dalam acara, untuk pemberian lewat transfer bank; formulir hanya berisi Nama, Alamat, dan Nominal | Must have |
| FR-10 | Pengguna dapat mencari tamu berdasarkan nama dan alamat, hanya di dalam keluarganya sendiri | Must have |
| FR-11 | Sistem memberi peringatan pencocokan nama dan alamat saat penyimpanan, hanya terhadap data di dalam keluarga yang sama | Must have |
| FR-12 | Pengguna dapat menautkan data baru ke orang lama atau menyimpannya sebagai orang baru, hanya di dalam keluarga yang sama | Must have |
| FR-13 | Menu Rangkuman menampilkan total nominal per orang dari semua acara di dalam keluarga yang sama | Must have |
| FR-14 | Menu Rangkuman menampilkan total, jumlah tamu, dan rata-rata per acara | Must have |
| FR-15 | Sistem menandai baris hasil OCR dengan skor kepercayaan rendah | Should have |
| FR-16 | Sistem memeriksa kualitas foto dan menyarankan foto ulang bila buruk | Should have |
| FR-17 | Pengguna dapat memindai banyak halaman secara berurutan dalam satu sesi | Should have |
| FR-18 | Pengguna dapat mengekspor / mengunduh data acara dan rangkuman keluarganya sendiri ke Excel / CSV dan ke PDF (Bagian 5.13); ekspor hanya berisi data keluarga aktif | Must have |
| FR-19 | Pengguna dapat menggabungkan dua data orang yang terlanjur ganda | Should have |
| FR-20 | Pengguna dapat menghapus foto asli setelah data dikonfirmasi | Should have |
| FR-21 | Pencarian menyediakan saran otomatis saat pengguna mengetik | Could have |
| FR-22 | Dashboard menampilkan statistik tren nominal antar tahun | Could have |
| FR-23 | Pengguna paket gratis mengatur API key OCR miliknya sendiri di menu Pengaturan akunnya — untuk Datalab/Chandra dan untuk Gemini AI Studio, serta opsional Google Vision; setiap key tersimpan terenkripsi per akun, tampil tersamarkan, dan tidak dapat dipakai pengguna lain. Pengguna paket berbayar / premium tidak mengisi key: API key diaturkan oleh pemilik server (FR-42) — **catatan v1.10: belum diimplementasikan; formulir kunci keluarga disembunyikan, lihat Bagian 5.8 dan 19** | Must have |
| FR-24 | Sistem memakai Datalab / Chandra API sebagai jalur OCR utama, dengan fallback otomatis ke Gemini AI Studio lalu Google Vision bila penyedia utama gagal / habis kuota; Tesseract CPU lokal hanya sebagai fallback darurat. Pemilik dapat menonaktifkan / mengaktifkan tiap penyedia dari Panel Pemilik. Nama model Gemini diselesaikan per scan lewat ListModels (model lama yang pensiun dilewati), dan nama model yang dipakai dicatat di log server | Must have |
| FR-25 | Jika tidak ada API key yang valid untuk penyedia yang aktif, scan tidak dapat dijalankan dan aplikasi menampilkan penyebab galat yang sebenarnya beserta panduan; input manual tetap dapat digunakan pada semua paket — **catatan v1.10: pengisian key per keluarga belum diimplementasikan (lihat FR-23)** | Must have |
| FR-26 | Pengguna dapat memilih penyedia OCR utama dan mengganti / menghapus API key-nya di Pengaturan; key baru divalidasi sebelum disimpan | Should have |
| FR-27 | Entri manual hanya berisi Nama, Alamat, dan Nominal — tanpa penanda sumber, tanpa nama bank, tanpa tanggal khusus, dan tanpa catatan / bukti; tidak ada unggahan atau scan bukti transfer | Must have |
| FR-28 | Data manual masuk ke pencarian, pencocokan nama pintar, dan rangkuman acara yang sama seperti data hasil scan, tanpa penanda atau filter sumber | Must have |
| FR-29 | Pengguna dapat mengoreksi — termasuk mengedit nominal yang sudah masuk — dan menghapus data manual maupun data hasil scan, baik sebelum disimpan (pada pemeriksaan entri / preview) maupun sesudah disimpan (dari daftar tamu dan detail orang), dengan konfirmasi sebelum penghapusan dan sesuai hak peran pada FR-31 | Must have |
| FR-30 | Pemilik akun dapat mengundang akun keluarga lain sebagai anggota keluarga **untuk satu acara tertentu lewat tautan undangan acara tersebut** (Bagian 5.14); anggota keluarga dapat menambah data pada acara tersebut dan hanya dapat mengubah serta menghapus data yang dia input sendiri, sedangkan pemilik akun dapat mengubah dan menghapus semua data | Must have |
| FR-31 | Sistem mencatat penginput (`diinput_oleh`) pada setiap Catatan Tamu dan menegakkan aturan peran: pemilik = semua hak, anggota keluarga = edit / hapus hanya data miliknya sendiri | Must have |
| FR-32 | Setiap Keluarga adalah tenant terpisah: setiap Acara, Orang, Catatan Tamu, Hasil Scan, dan Kredensial OCR wajib memiliki `keluarga_id`, dan data satu keluarga tidak boleh terlihat, dicari, dicocokkan, atau ditotalkan dengan data keluarga lain | Must have |
| FR-33 | Setiap query data wajib difilter berdasarkan `keluarga_id` keluarga aktif pengguna, dan tidak ada endpoint yang mengembalikan data lintas keluarga — termasuk daftar, detail, pencarian, saran otomatis, pencocokan, rangkuman, statistik, dan ekspor | Must have |
| FR-34 | Anggota keluarga hanya dapat mengakses keluarga yang mengundangnya dan pemilik akun hanya melihat keluarganya sendiri; percobaan akses ke data keluarga lain ditolak tanpa membocorkan keberadaan data tersebut | Must have |
| FR-35 | Pengujian isolasi antar keluarga wajib dijalankan dan lulus sebagai bagian dari kriteria penerimaan; kebocoran data antar keluarga diperlakukan sebagai cacat kritis (blocking) yang menghentikan rilis sampai diperbaiki dan diuji ulang | Must have |
| FR-36 | Pemilik server menyediakan aplikasi sebagai satu layanan terpusat yang ditawarkan ke banyak keluarga pengguna: pendaftaran mandiri membuat tenant keluarga baru, dan setiap keluarga memakai fitur yang sama sesuai peran akunnya di keluarga tersebut | Must have |
| FR-37 | Alat operasional pemilik server hanya menampilkan metadata layanan (misalnya jumlah keluarga terdaftar, status akun, pemakaian agregat) dan tidak menyediakan akses untuk melihat isi data acara, tamu, nominal, foto, atau rangkuman keluarga pengguna | Must have |
| FR-38 | Pengguna dapat membuat undangan digital dari template yang disediakan pemilik server, mengisi detail acara, dan mendapatkan tautan undangan yang dapat dinonaktifkan; tautan hanya menampilkan isi undangan dan **dapat dibuka tamu tanpa login dan tanpa akun CATETAMU** | Versi 2.0 |
| FR-39 | Pengguna dapat membagikan tautan undangan lewat WhatsApp, menyusun daftar tamu undangan pada acara (termasuk dari data Orang di keluarga yang sama), dan tamu dapat memberi serta memperbarui RSVP — tanpa login — yang tercatat pada daftar tersebut | Versi 2.0 |
| FR-40 | Daftar tamu undangan dan RSVP terhubung dengan pencatatan setelah acara: saat Catatan Tamu disimpan, pencocokan nama pintar membandingkannya juga dengan daftar tamu undangan pada acara dan keluarga yang sama; RSVP sendiri tidak menciptakan Catatan Tamu atau nominal | Versi 2.0 |
| FR-41 | Sistem menerapkan paket gratis dan berbayar / premium (Bagian 5.12): halaman scan buku tamu gratis **1.000 halaman per keluarga, seumur hidup**; halaman berikutnya memerlukan paket berbayar yang aktif untuk acara tersebut; gate menolak sebelum panggilan OCR; baca ulang draf tidak menambah hitungan kuota; membuang draf mengembalikan kuota; scan gagal / duplikat / bukan gambar tidak dihitung; pesan kuota habis dilengkapi tombol "Lihat Paket"; teks pemakaian memakai "(total)"; pemakaian dan sisa batas ditampilkan dan diperingatkan sebelum habis; data lama tetap dapat dicari, diedit, dirangkum, dan diekspor pada semua paket | Must have |
| FR-42 | Untuk pengguna paket berbayar / premium, pemilik server menyediakan dan mengelola API key OCR secara terpusat; pengguna berbayar dapat langsung scan tanpa mengisi key apa pun, dan key milik pemilik server tidak pernah ditampilkan atau diberikan kepada pengguna | Must have |
| FR-43 | Pemilik acara dapat membuat tautan undangan anggota keluarga khusus untuk satu acara, yang dapat dinonaktifkan / dibuat ulang; calon anggota yang membuka tautan wajib login, menerima notifikasi "Anda terundang sebagai anggota keluarga [nama keluarga] untuk acara [nama acara]", dan hanya setelah menekan Gabung data acara tersebut tampil untuknya. Satu akun dapat sekaligus menjadi pemilik acara pada keluarganya sendiri dan anggota pada acara keluarga lain, dan kedua ruang data itu tetap terpisah | Must have |
| FR-44 | Undangan digital (Versi 2.0) memiliki opsi gratis dan premium: gratis dengan fitur / template dasar, premium dengan fitur / template lebih lengkap; tamu penerima undangan tidak memerlukan akun pada kedua opsi tersebut | Versi 2.0 |
| FR-45 | Pemilik aplikasi memiliki panel pengaturan khusus pemilik untuk mengatur paket secara dinamis tanpa mengubah kode: batas gratis scan, definisi dan nama paket, harga rupiah, masa berlaku, kuota dan fitur premium, rekening tujuan transfer, dan status penjualan paket; perubahan tersimpan sebagai pengaturan layanan, tampil sebagai nilai terbaru di halaman paket pengguna, dan dicatat di riwayat pengaturan (Bagian 5.15.1) | Must have |
| FR-46 | Pembayaran paket berbayar dilakukan via transfer bank: aplikasi menampilkan instruksi transfer dari pengaturan pemilik, pengguna menandai pembayaran sebagai sudah ditransfer (status menunggu verifikasi), pemilik memverifikasi manual (setujui / tolak) di panel pemilik setelah memeriksa dana masuk, dan paket hanya aktif setelah disetujui (Bagian 5.15.2) | Must have |
| FR-47 | Sistem mendukung masa berlaku paket yang dinamis dan berdampingan: paket sekali pakai per acara (terikat ke satu acara), paket bulanan, dan paket 1 tahun, dengan lama berlaku masing-masing dibaca dari pengaturan pemilik, bukan nilai tetap di kode; sistem menampilkan paket aktif, tanggal berakhir, dan peringatan menjelang berakhir (Bagian 5.12 dan 5.15.3) | Must have |
| FR-48 | Setelah masa berlaku paket habis — termasuk langganan 1 tahun — data pengguna tetap tersimpan dan tidak terhapus: akses premium berhenti, tetapi acara, tamu, nominal, dan rangkuman tetap dapat dilihat, dicari, dan diekspor; penghapusan data tidak pernah terjadi otomatis karena paket berakhir (Bagian 5.15.3) | Must have |
| FR-49 | Pengguna yang paketnya habis dapat berlangganan lagi lewat alur transfer dan verifikasi yang sama; setelah terverifikasi, paket aktif kembali atas data lama yang tersimpan tanpa migrasi atau impor ulang (Bagian 5.15.3) | Must have |
| FR-50 | Pemilik aplikasi memiliki dashboard pemilik yang lengkap: jumlah keluarga terdaftar dan aktif, paket aktif / hampir habis / berakhir, jumlah pembayaran menunggu verifikasi, total scan bulan ini (dirinci key server dan key pengguna sendiri), dan pemakaian serta sisa kuota OCR server dengan peringatan bila menipis — hanya agregat metadata layanan, tanpa isi data keluarga mana pun (Bagian 5.16.1) | Must have |
| FR-51 | Pemilik aplikasi dapat mengelola pengguna / keluarga tanpa melihat isi datanya: melihat daftar keluarga beserta pemilik akun, tanggal daftar, status akun, dan status paket tiap keluarga; menonaktifkan sementara akun yang menyalahgunakan layanan dengan alasan tercatat (data tidak dihapus); memicu pengaturan ulang akses / pencabutan sesi; dan mengaktifkan kembali akun — semua tindakan tercatat (Bagian 5.16.2) | Must have |
| FR-52 | Pemilik aplikasi dapat mengelola API key server: melihat pemakaian key Chandra / Gemini milik server per periode dan per keluarga dalam angka halaman / request saja, mengganti (rotasi) key bila diduga bocor dengan validasi key baru dan penonaktifan key lama, dan menetapkan batas pemakaian key server per keluarga agar satu keluarga tidak menghabiskan kuota keluarga lain; key server terenkripsi, tersamarkan, dan tidak pernah ditampilkan kepada pengguna (Bagian 5.16.3) | Must have |
| FR-53 | Pemilik aplikasi dapat melakukan tindakan paket manual dengan alasan dan catatan audit wajib: memberi paket gratis percobaan, memperpanjang paket (termasuk yang pembayarannya terlambat terverifikasi), dan membatalkan paket disertai pencatatan pengembalian dana; tindakan manual tidak mengubah isi data keluarga sasaran, dan data tetap tersimpan setelah pembatalan (Bagian 5.16.4) | Must have |
| FR-54 | Pemilik aplikasi dapat membuat dan menjadwalkan pengumuman di dalam aplikasi (judul, isi, tanggal tampil / berhenti, sasaran: semua keluarga, paket tertentu, atau keluarga tertentu) untuk perubahan harga, perawatan server, gangguan, atau fitur baru; pengguna melihatnya sebagai pemberitahuan setelah masuk dan dapat menutupnya setelah dibaca (Bagian 5.16.5) | Must have |
| FR-55 | Pemilik aplikasi dapat melihat laporan pemilik per periode: rekap pemasukan dari pembayaran transfer yang terverifikasi dirinci per paket (pembayaran ditolak dan pengembalian dana terpisah), paket yang paling laku, dan keluarga aktif serta keluarga baru per bulan; laporan hanya berisi angka layanan dan harga paket, bukan nominal pemberian tamu atau isi data keluarga, dan dapat diekspor untuk pembukuan pemilik (Bagian 5.16.6) | Must have |
| FR-56 | Pengguna dapat membuat tiket bantuan / dukungan di dalam aplikasi dan pemilik aplikasi dapat membalas serta mengelola status tiket dari panel pemilik; tiket satu keluarga tidak terlihat keluarga lain. Melihat isi data keluarga pelapor untuk keperluan dukungan hanya boleh setelah pemilik akun keluarga tersebut menyetujui permintaan persetujuan di dalam tiket, terbatas pada keluarga dan tiket tersebut serta jangka waktu yang dinyatakan, berakhir otomatis, dan tercatat; tanpa persetujuan, pemilik hanya membantu dari uraian pengguna dan metadata layanan (Bagian 5.16.7) | Must have |
| FR-57 | Aplikasi tersedia sebagai PWA nyata: manifest + service worker, dapat dipasang ke layar utama ponsel, app shell di-cache dan data tidak pernah di-cache | Must have |
| FR-58 | Akses pemilik memakai kunci pemilik yang dikirim lewat body POST `/pemilik` (bukan query URL); satu gerbang login di depan untuk semua menu; sesi kedaluwarsa menampilkan pesan yang jelas dan mengarahkan ke Masuk; pemilik akun dapat mengakhiri sesi keluarga dari semua perangkat lain ("Keluar dari semua perangkat lain") | Must have |
| FR-59 | Pemilik dapat menghapus satu keluarga dari Kelola Pelanggan dengan pengaman: Keluarga Utama (id 1) tidak dapat dihapus, keluarga berpaket aktif ditolak, wajib mengetik nama keluarga persis dan mengisi alasan, penghapusan atomik beserta berkasnya, sesi dicabut, dan tindakan tercatat di log pemilik | Must have |
| FR-60 | Navigasi ponsel memakai pola "4 + Lainnya" (keluarga: Beranda, Acara, +, Cari, Lainnya; pemilik: Pemilik, Permohonan, Pelanggan, Paket, Lainnya); menu selebihnya — termasuk Tema — ada di lembar Lainnya; tidak ada menu yang hilang dan tidak ada tombol tema mengambang | Must have |
| FR-61 | Pindai Foto dan Tambah Manual dibuka sebagai popup (lembar bawah di ponsel, modal di desktop); bila belum ada acara, tampil popup "Belum ada acara" dengan tombol Buat Acara; tombol masuk tidak pernah dinonaktifkan tanpa penjelasan | Must have |
| FR-62 | Endpoint `GET /api/ringkasan-dashboard` menyediakan agregat layanan saja untuk dashboard eksternal, dengan autentikasi header `x-kunci-pemilik`, CORS khusus jalur tersebut, dan rate limit 60/jam; tanpa header / header salah mengembalikan 403 dan tanpa data per tamu | Must have |
| FR-63 | Perbaikan alur yang sudah live: anggota keluarga dapat membuat dan membalas tiket bantuan (bukan hanya pemilik); guard fuzzy RSVP memeriksa nama persis sebelum pencocokan mirip; persetujuan pembelian menolak permohonan yang harganya null; pencarian angka mencocokkan nominal; tanggal ekspor memakai zona Asia/Jakarta; nominal kosong pada Tambah Manual disimpan sebagai Rp 50.000; teks bantuan pencarian menyebut nama, alamat, atau nominal | Must have |

## 8. Model data

Model data sengaja dibuat sederhana. Inti datanya hanya tiga field tamu, yang dihubungkan ke Acara dan ke Orang agar total antar acara dapat dihitung. Di atas itu, setiap entitas data wajib terikat ke satu **Keluarga** sebagai tenant — inilah kunci isolasi antar keluarga pada Bagian 5.9.

| Entitas | Field utama | Keterangan |
|---|---|---|
| Keluarga | id, nama_keluarga, pemilik_id (pengguna_id pemilik akun), dibuat_pada | Satu tenant. Setiap pendaftaran pemilik akun membuat satu Keluarga baru. Semua data di bawah ini milik tepat satu Keluarga |
| Pengguna | id, nama, email, kata sandi terenkripsi | Satu akun. Peran pemilik / anggota tidak disimpan sebagai peran global, melainkan per keanggotaan keluarga (lihat Anggota Keluarga), karena satu akun dapat menjadi anggota di lebih dari satu keluarga yang mengundangnya |
| Sesi Masuk | id, pengguna_id, token sesi ter-hash (sha256), dibuat_pada, kedaluwarsa_pada | Token sesi hanya disimpan sebagai hash; sesi kedaluwarsa ditolak dengan pesan yang jelas dan pengguna diarahkan masuk lagi; pemilik akun dapat mencabut semua sesi lainnya ("Keluar dari semua perangkat lain") |
| Anggota Keluarga | id, keluarga_id, acara_id, pengguna_id, peran (pemilik / anggota_keluarga), status_undangan (menunggu / bergabung / ditolak / dicabut) | Hubungan undangan antara satu Keluarga, **satu Acara**, dan satu akun — undangan bersifat per acara (Bagian 5.14). Peran berlaku hanya untuk acara tersebut: pemilik dapat melakukan semuanya di keluarganya, anggota keluarga hanya dapat mengubah data yang dia input sendiri pada acara yang mengundangnya. Satu akun dapat memiliki banyak baris Anggota Keluarga untuk acara yang berbeda, dan baris terpisah sebagai pemilik pada keluarganya sendiri |
| Undangan Anggota | id, keluarga_id, acara_id, token_tautan (ter-hash), aktif, dibuat_oleh (pengguna_id), dibuat_pada | Tautan undangan anggota keluarga untuk tepat satu acara. Token acak dan ter-hash, kedaluwarsa 30 hari setelah dibuat, dapat dinonaktifkan / dibuat ulang oleh pemilik. Membuka tautan tidak membuka data; data acara baru tampil setelah calon anggota login, menerima notifikasi undangan, dan menekan Gabung |
| Pengaturan Paket (Definisi Paket) | id, nama_paket, jenis_masa_berlaku (sekali_pakai_per_acara / bulanan / tahunan / jangka_lain), lama_berlaku_hari, harga_rupiah, kuota_halaman_scan, fitur_premium (daftar fitur), aktif_dijual, diperbarui_oleh, diperbarui_pada | **Diatur dinamis oleh pemilik aplikasi lewat panel pengaturan (Bagian 5.15.1)** — bukan nilai tetap di kode. Satu baris per paket yang ditawarkan. Perubahan dicatat di riwayat pengaturan dan tidak mengubah paket yang sudah aktif secara surut |
| Pengaturan Layanan | id, kunci, nilai, diperbarui_oleh, diperbarui_pada | Pengaturan global dinamis pemilik aplikasi, misalnya batas_halaman_gratis (nilai awal 1.000), nama bank / nomor rekening / nama pemilik rekening tujuan transfer, teks instruksi pembayaran, dan daftar penyedia OCR yang dinonaktifkan (`penyedia_ocr_nonaktif_json`) |
| Paket Keluarga | id, keluarga_id, definisi_paket_id (boleh kosong untuk gratis), acara_id (wajib hanya untuk paket sekali pakai per acara), jenis_paket (gratis / berbayar), harga_saat_beli, halaman_scan_terpakai, batas_halaman_gratis, status (aktif / menunggu_verifikasi / berakhir / ditolak), berlaku_mulai, berlaku_sampai | Paket langganan satu keluarga (Bagian 5.12 dan 5.15). Harga dan masa berlaku disalin dari Definisi Paket saat pembelian terverifikasi, agar perubahan pengaturan berikutnya tidak mengubah paket yang sedang berjalan. Menentukan batas halaman scan gratis, apakah API key OCR diatur sendiri (gratis) atau diaturkan pemilik server (berbayar), dan — pada Versi 2.0 — tingkat fitur undangan digital (gratis / premium). **Berakhirnya `berlaku_sampai` hanya mengubah status paket menjadi berakhir — tidak menghapus Acara, Orang, Catatan Tamu, atau data lain keluarga tersebut** |
| Pembayaran Paket | id, keluarga_id, paket_keluarga_id, jumlah_rupiah, bank_tujuan, status (menunggu_verifikasi / disetujui / ditolak), ditandai_ditransfer_pada, diverifikasi_oleh (pemilik aplikasi), diverifikasi_pada, alasan_penolakan | Satu pembelian paket via transfer bank (Bagian 5.15.2). Pengguna menandai sudah ditransfer; pemilik aplikasi memverifikasi manual setelah memeriksa dana masuk di banknya. Paket Keluarga baru aktif bila pembayaran ini disetujui |
| Kredensial OCR Pengguna | id, keluarga_id, pengguna_id, penyedia (datalab / gemini / google_vision), api_key terenkripsi, status_valid, penyedia_utama | Satu baris per penyedia per pengguna di dalam satu keluarga, **untuk pengguna paket gratis**; API key milik pengguna sendiri, terenkripsi per akun, tersamarkan saat ditampilkan, tidak dapat dipakai akun atau keluarga lain. Pengguna paket berbayar tidak memiliki baris ini untuk scan-nya — scan mereka memakai Kredensial OCR Pemilik Server yang terpisah, tidak terikat ke keluarga mana pun, dan tidak pernah ditampilkan kepada pengguna |
| Acara | id, keluarga_id, dibuat_oleh (pengguna_id), nama, jenis, tanggal, lokasi, catatan | Satu acara pesta, selalu milik tepat satu keluarga |
| Orang | id, keluarga_id, nama_utama, alamat_utama | Identitas unik satu tamu lintas acara **di dalam satu keluarga**. Orang yang sama secara nama dan alamat di keluarga lain adalah baris Orang yang berbeda dan tidak pernah ditautkan |
| Catatan Tamu | id, keluarga_id, acara_id, orang_id, diinput_oleh (pengguna_id), nama_tertulis, alamat_tertulis, nominal | Satu baris pemberian pada satu acara, dari scan maupun entri manual; hanya tiga field tamu — tanpa sumber, tanpa tanggal khusus, tanpa catatan, dan tanpa bukti. Field `diinput_oleh` hanya untuk menegakkan hak edit peran, bukan penanda sumber. `keluarga_id` pada baris ini wajib sama dengan `keluarga_id` Acara dan Orang-nya |
| Hasil Scan | id, keluarga_id, acara_id, foto_url, status, dibuat_pada, diinput_oleh (pengguna_id) | Status: draf, dikonfirmasi, dibatalkan. Foto dan hasil scan hanya dapat diakses di dalam keluarganya |
| Kredensial OCR Pemilik Server | id, penyedia (datalab / gemini), api_key terenkripsi, status (aktif / diganti / dinonaktifkan), dibuat_pada, diganti_pada | Key milik pemilik server untuk pengguna berbayar (Bagian 5.16.3). Tidak terikat ke keluarga mana pun, tampil tersamarkan hanya di panel pemilik, dan tidak pernah ditampilkan kepada pengguna. Pemakaian dicatat per keluarga dalam angka halaman / request pada catatan pemakaian OCR server, tanpa isi foto atau hasil scan |
| Batas Pemakaian OCR Server | id, keluarga_id, penyedia, batas_halaman_per_periode, periode (harian / bulanan / per_paket), halaman_terpakai_periode | Batas pemakaian key server per keluarga yang ditetapkan pemilik (Bagian 5.16.3) agar satu keluarga tidak menghabiskan kuota bersama. Mencapai batas hanya menghentikan scan key-server keluarga tersebut, bukan keluarga lain |
| Pengumuman | id, judul, isi, sasaran (semua / paket_tertentu / keluarga_tertentu), sasaran_id (boleh kosong), tampil_mulai, tampil_sampai (boleh kosong), dibuat_oleh (pemilik aplikasi), dibuat_pada | Pengumuman pemilik ke pengguna (Bagian 5.16.5). Tidak memuat data keluarga mana pun |
| Tiket Bantuan | id, keluarga_id, dibuat_oleh (pengguna_id), judul, kategori, uraian, status (baru / sedang_ditangani / menunggu_balasan_pengguna / selesai), dibuat_pada, diperbarui_pada | Tiket bantuan satu keluarga (Bagian 5.16.7). Hanya dapat dilihat keluarga pembuatnya dan pemilik aplikasi; tidak terlihat keluarga lain. Balasan disimpan sebagai pesan tiket dengan pengirim (pengguna / pemilik aplikasi) dan waktu |
| Persetujuan Akses Dukungan | id, tiket_id, keluarga_id, diminta_oleh (pemilik aplikasi), disetujui_oleh (pengguna_id pemilik akun, boleh kosong), status (diminta / disetujui / ditolak / berakhir), berlaku_mulai, berlaku_sampai, dibuat_pada | Persetujuan pemilik akun agar pemilik aplikasi dapat melihat data keluarganya untuk satu tiket dukungan (Bagian 5.16.7). Tanpa baris berstatus disetujui dan masih berlaku, akses dukungan ke isi data keluarga tersebut tidak ada. Berakhir otomatis pada `berlaku_sampai` dan seluruhnya tercatat |
| Tindakan Paket Manual | id, keluarga_id, paket_keluarga_id, jenis_tindakan (beri_percobaan / perpanjang / batalkan_dan_refund), lama_atau_nilai, jumlah_refund (boleh kosong), alasan, dilakukan_oleh (pemilik aplikasi), dilakukan_pada | Catatan audit setiap tindakan paket manual pemilik (Bagian 5.16.4), termasuk pengembalian dana yang dilakukan di luar aplikasi. Juga dipakai untuk mencatat penonaktifan / pengaktifan kembali akun pada Bagian 5.16.2 melalui catatan tindakan pemilik yang setara |
| Template Undangan | id, nama_template, isi_template, aktif | **Versi 2.0.** Template global yang disediakan pemilik server dan dipakai semua keluarga. Tidak memuat data keluarga mana pun |
| Undangan Digital | id, keluarga_id, acara_id, template_id, isi_undangan, token_tautan (ter-hash), aktif, dibuat_oleh (pengguna_id) | **Versi 2.0.** Satu undangan untuk satu acara di dalam satu keluarga. Token tautan disimpan ter-hash agar tautan tidak dapat ditebak dari ID |
| Tamu Undangan | id, keluarga_id, acara_id, undangan_id, orang_id (boleh kosong), nama, alamat, status_rsvp (hadir / tidak_hadir / belum_pasti / belum_menjawab), jumlah_orang, diperbarui_pada | **Versi 2.0.** Satu tamu pada daftar tamu undangan satu acara, beserta RSVP-nya. Bukan Catatan Tamu: tidak memiliki nominal dan tidak masuk rangkuman. `orang_id` menautkan ke Orang di keluarga yang sama bila tamu diambil dari data yang sudah ada |

Penjelasan penting:

- **Orang** dan **Catatan Tamu** dipisah. Catatan Tamu menyimpan nama dan alamat persis seperti tertulis di buku tamu pada acara itu, sedangkan Orang adalah identitas gabungannya. Pemisahan ini membuat rangkuman per orang dapat dihitung tanpa menghapus data asli per acara.
- Nominal disimpan sebagai bilangan bulat dalam Rupiah, tanpa desimal, untuk menghindari kesalahan pembulatan.
- **Tidak ada field sumber, tanggal khusus, catatan, atau bukti pada Catatan Tamu.** Entri manual dan hasil scan disimpan dengan bentuk yang sama persis: Nama, Alamat, dan Nominal. Tidak ada unggahan atau scan bukti transfer — bukti transfer tersimpan di bank, bukan di aplikasi.
- **Hak edit mengikuti `diinput_oleh`.** Pemilik akun dapat mengedit dan menghapus Catatan Tamu apa pun. Anggota keluarga hanya dapat mengedit dan menghapus Catatan Tamu yang `diinput_oleh`-nya adalah dirinya sendiri.
- Satu Orang dapat memiliki banyak Catatan Tamu, maksimal satu catatan per acara, kecuali pengguna secara sadar menambahkan catatan kedua pada acara yang sama.
- **`keluarga_id` adalah filter wajib, bukan field pajangan.** Setiap query baca dan tulis atas Acara, Orang, Catatan Tamu, Hasil Scan, dan Kredensial OCR wajib menyertakan filter `keluarga_id` yang diambil dari sesi pengguna (keluarga aktif), bukan dari parameter yang dikirim klien. Relasi yang `keluarga_id`-nya tidak cocok — misalnya Catatan Tamu yang menunjuk Acara atau Orang dari keluarga lain — harus ditolak oleh sistem dan dicatat sebagai percobaan akses lintas tenant.
- Keunikan dan pencocokan berlaku per keluarga: tidak ada batasan unik global atas nama / alamat Orang, karena keluarga yang berbeda boleh memiliki tamu dengan nama dan alamat yang sama tanpa saling terkait.
- **Entitas undangan digital adalah entitas Versi 2.0** dan tidak mengubah model MVP: Catatan Tamu tetap hanya berisi Nama, Alamat, dan Nominal, dan Tamu Undangan tidak pernah dihitung sebagai Catatan Tamu. Keterhubungan keduanya hanya lewat penautan `orang_id` dan pencocokan pada acara dan keluarga yang sama saat pencatatan setelah acara.

## 9. Arsitektur teknis — TypeScript / Bun

### 9.1 Pilihan teknologi yang dipakai (keadaan live, v1.10)

| Lapisan | Pilihan | Catatan |
|---|---|---|
| Backend | TypeScript dengan Bun (server HTTP mandiri, `standalone/`) | Dijalankan lewat PM2; build client + server dengan Bun |
| Frontend web | React 19 + Tailwind CSS | Dibangun dengan Bun |
| Basis data | SQLite (libsql) + Drizzle ORM | Satu berkas basis data lokal di server |
| Migrasi basis data | Skrip migrasi SQL bernomor (`drizzle/0001`–`0010`), diterapkan otomatis saat server start | — |
| Penyimpanan foto | Berkas lokal di `data/files/` (foto scan, bukti transfer, foto sampul undangan), diakses lewat gate `/files/` (Bagian 11) | — |
| OCR tulisan tangan (tanpa GPU) | Datalab / Chandra API (jalur utama, via API) | Gemini AI Studio sebagai cadangan; Google Vision sebagai opsi terakhir; Tesseract CPU lokal hanya fallback darurat — rincian di Bagian 9.3 |
| Pencarian | Kueri SQL atas data keluarga aktif, dengan pencocokan nama / alamat / nominal (Bagian 5.5) | — |
| Autentikasi | Sesi berbasis cookie aman + hash kata sandi PBKDF2-SHA-256 (600.000 iterasi, garam acak 16 byte; hash lama SHA-256 ditingkatkan saat login) | OAuth Google sebagai tambahan (belum diimplementasikan) |
| Isolasi tenant | Filter `keluarga_id` wajib pada setiap query, ditegakkan di lapisan akses data (bukan hanya di tampilan) | — |

### 9.2 Alasan pemilihan TypeScript / Bun (koreksi dari usulan Rust)

Usulan awal (v1.0–v1.9) memakai Rust — Axum, Leptos / Yew, PostgreSQL, SQLx, Argon2. Usulan itu **tidak dipakai**: aplikasi yang dibangun dan live memakai TypeScript dengan Bun (backend) dan React (frontend), dengan SQLite + Drizzle. Alasan yang berlaku untuk tumpukan yang dipakai:

- Satu bahasa (TypeScript) untuk backend dan frontend mengurangi perbedaan tumpukan teknologi dan mempercepat iterasi.
- Bun menjalankan server dan membangun client dengan cepat tanpa langkah perkakas yang berat, cocok untuk server kecil (VPS 1,87 GB RAM, ARM) yang menjalankan aplikasi lewat PM2.
- SQLite cukup untuk beban layanan ini (satu server, data per keluarga terisolasi) tanpa mengoperasikan server basis data terpisah; migrasi SQL bernomor menjaga skema tetap terkendali.
- Sistem tipe TypeScript yang ketat tetap mengurangi kesalahan pada data nominal dan relasi antar entitas, seperti yang dimaksud usulan Rust semula.

### 9.3 Pilah OCR tanpa GPU — keputusan final

Syarat keras untuk MVP: **aplikasi tidak boleh membutuhkan GPU.** Server tidak menjalankan model OCR besar secara lokal. Semua pembacaan tulisan tangan dilakukan lewat API penyedia (GPU berada di sisi penyedia), kecuali fallback darurat di CPU.

| Prioritas | Penyedia | Cara jalan | Gratisan / batas | Kekuatan & catatan |
|---|---|---|---|---|
| 1 — Jalur utama | **Datalab / Chandra API** | API terkelola, tanpa GPU di sisi aplikasi | Gratis sekitar 40.000 halaman pada paket yang sudah diperoleh pemilik proyek; batas mengikuti akun Datalab masing-masing pengguna | Model OCR khusus dokumen: tabel, formulir, dan tulisan tangan, dengan hasil terstruktur (HTML / Markdown / JSON). Paling cocok untuk tabel buku tamu Nama, Alamat, Nominal. Chandra adalah model Python di belakang API — aplikasi cukup memanggil API-nya, tidak menjalankan modelnya |
| 2 — Cadangan | **Gemini AI Studio (Gemini API)** | API terkelola, tanpa GPU di sisi aplikasi | Gratis tanpa kartu kredit, sekitar 1.500 request/hari (batas dapat berubah mengikuti kebijakan AI Studio) | Multimodal: dapat diminta mengeluarkan JSON Nama, Alamat, Nominal langsung dari foto. Risiko: model bahasa dapat menebak / mengarang bila tulisan tidak jelas — karena itu preview dan konfirmasi pengguna (Bagian 5.3) wajib, dan nominal tidak pernah ditebak. **Nama model tidak dikunci di kode**: setiap scan meminta daftar model (ListModels) dan memilih yang mendukung generateContent; model lama `gemini-2.0-flash` pensiun oleh Google pada 1 Juni 2026 dan menyebabkan 404 sebelum perbaikan ini; model yang terbukti live pada 9 Desember 2026 adalah `gemini-3.5-flash-lite`, dan nama model yang dipakai dicatat di log server pada setiap percobaan |
| 3 — Opsi terakhir | **Google Cloud Vision** | API terkelola, tanpa GPU di sisi aplikasi | 1.000 request/bulan, **butuh kartu kredit / akun penagihan** Google Cloud | OCR dokumen yang matang (`DOCUMENT_TEXT_DETECTION`, petunjuk bahasa `id`), tetapi syarat kartu kredit membuatnya paling berat bagi pengguna awam, sehingga bukan jalur utama |
| Darurat saja | **Tesseract (CPU lokal)** | Berjalan lokal di CPU server, tanpa API key | Gratis, tanpa kuota | Lemah sekali untuk tulisan tangan; hanya layak untuk teks cetak yang rapi. Hanya dipakai bila semua API tidak tersedia, dan hasilnya wajib ditandai sebagai kualitas rendah di preview |

**Yang dicoret untuk MVP tanpa GPU — dicatat sebagai alternatif self-host di masa depan:**

- **PaddleOCR-VL-1.6** (Baidu, ±0,9B parameter, Apache 2.0) dan **GLM-OCR** (Zhipu, ±0,9B, MIT) di atas kertas lebih ringan dan skor benchmark-nya lebih tinggi dari Chandra. Namun keduanya tetap membutuhkan GPU agar layak dipakai (menit per halaman bila dipaksa di CPU), sehingga **dicoret dari MVP**. Keduanya dicatat untuk dievaluasi kembali pada Versi 2.0 bila volume scan sudah besar dan self-hosting dengan GPU menjadi masuk akal.
- Chandra self-hosted (vLLM) juga dicoret untuk MVP dengan alasan yang sama: membutuhkan GPU seperti A100 / RTX 4090. Yang dipakai adalah Chandra lewat **Datalab API**.
- **TrOCR + OpenCV (self-host, tanpa API) diuji pada 9 Desember 2026 dan dinyatakan TIDAK LAYAK.** Prototipe ONNX (trocr-small-handwritten, int8) pada foto buku tamu asli: segmentasi baris OpenCV berhasil 26/26 baris, tetapi TrOCR membaca **0/26 baris dengan benar** — tidak satu nominal atau nama pun keluar; keluarannya halusinasi bahasa Inggris yang fasih. Varian yang dicoba (fp32, aspect-pad, binarisasi Otsu, buang garis tabel, upscale 3x) semuanya gagal, dan model base yang lebih besar justru lebih buruk. Akar masalah: mismatch domain — TrOCR dilatih pada kursif Inggris rapi (IAM), bukan tulisan tangan Indonesia kecil di atas garis tabel. Waktu 63,3 detik/halaman, memori puncak 297 MB (model base 1,36 GB — akan kehabisan memori di VPS). Satu-satunya jalan ke depan adalah fine-tuning dengan ratusan–ribuan baris tulisan tangan Indonesia berlabel. Sampai ada model yang terbukti, OCR mandiri tanpa API **tidak dibangun** — fallback dengan akurasi 0% akan menampilkan nama / nominal karangan di layar preview, lebih buruk daripada pesan galat yang jujur. Keputusan: tetap Datalab utama + Gemini cadangan.

### 9.4 Pipeline OCR tulisan tangan

1. **Pra-pemrosesan foto:** rotasi otomatis, koreksi kemiringan, peningkatan kontras, dan pemotongan area tabel buku tamu. Langkah ini berjalan di CPU dan tidak membutuhkan GPU.
2. **Pemilihan penyedia:** sistem memakai urutan Datalab / Chandra → Gemini AI Studio → Google Vision, melewati penyedia yang dinonaktifkan pemilik lewat toggle (Bagian 5.2). Nama model Gemini diselesaikan per scan lewat ListModels (Bagian 9.3). Bila satu penyedia gagal atau key-nya tidak valid, sistem mencoba penyedia berikutnya; bila tidak ada penyedia yang dapat dipakai, scan berhenti dan pengguna diberi tahu penyebab galat yang sebenarnya. Pada semua paket, sistem memeriksa gate kuota halaman scan keluarga tersebut **sebelum** memanggil OCR (Bagian 5.12) — input manual tetap bisa dipakai tanpa batas scan.
3. **Pemanggilan OCR:** foto dikirim ke API penyedia terpilih. Untuk Chandra, hasil terstruktur diminta dalam format yang mempertahankan tabel; untuk Gemini, hasil diminta sebagai JSON per baris; untuk Vision, gunakan mode deteksi dokumen dengan petunjuk bahasa `id`.
4. **Penguraian baris:** hasil dikelompokkan per baris, lalu dipetakan ke kolom Nama, Alamat, dan Nominal mengikuti tata letak umum buku tamu.
5. **Normalisasi nominal:** teks seperti "100", "100rb", "Rp 100.000", dan "seratus ribu" diubah menjadi angka Rupiah. Jika tidak dapat dipastikan, field dikosongkan dan ditandai untuk diperiksa pengguna, bukan ditebak — aturan ini terutama penting untuk hasil Gemini.
6. **Skor kepercayaan:** setiap baris diberi penanda keyakinan bila penyedia menyediakannya, atau ditandai perlu-periksa bila hasil antar-penyedia berbeda. Baris yang diragukan ditandai kuning pada preview; baris yang sangat diragukan ditandai merah.
7. **Konfirmasi manusia:** tidak ada hasil OCR yang menjadi data final tanpa melewati preview dan konfirmasi pengguna pada Bagian 5.3.

Catatan biaya dan kuota — dibedakan berdasarkan paket (Bagian 5.8 dan 5.12): **pengguna paket gratis** mengatur API key-nya sendiri di menu Pengaturan akunnya untuk Datalab/Chandra dan untuk Gemini AI Studio (serta opsional Google Vision), memakai akun penyedia miliknya sendiri, sehingga kuota gratis tersebut adalah kuota akunnya sendiri dan setiap tagihan di luar kuota gratis ditagihkan ke akunnya sendiri, bukan ke pemilik aplikasi; key tersebut tersimpan terenkripsi per akun, tampil tersamarkan, tidak dapat dilihat atau dipakai pengguna lain, dan hanya dipakai untuk scan milik akun tersebut. **Pengguna paket berbayar / premium tidak mengisi key apa pun:** pemilik server (CATETAMU) menyediakan dan mengelola kredensial OCR secara terpusat, dan pemakaian scan pengguna berbayar dihitung terhadap paketnya — termasuk batas halaman scan pada Bagian 5.12 (halaman gratis sampai batas yang ditetapkan, usulan awal 1.000 halaman per keluarga, selebihnya berbayar). Jumlah pemakaian ditampilkan per akun / per keluarga di menu Pengaturan, dan sistem memberi peringatan sebelum kuota atau batas halaman akun tersebut habis.

### 9.5 Batasan akurasi yang harus disampaikan ke pengguna

Tulisan tangan yang sangat miring, bertumpuk, memakai singkatan tidak umum, atau ditulis dengan tinta pudar dapat menghasilkan OCR yang keliru. Aplikasi wajib menyampaikan batasan ini pada layar scan pertama, dan desain preview yang mudah dikoreksi adalah mitigasi utamanya — bukan janji akurasi 100%.

### 9.6 Penegakan isolasi tenant pada arsitektur

Isolasi antar keluarga ditegakkan di backend, bukan hanya disembunyikan di tampilan:

- **Sumber `keluarga_id` hanya dari sesi.** Setelah pengguna masuk, server menentukan keluarga aktif dari keanggotaan pengguna yang terverifikasi. `keluarga_id` yang dikirim klien pada parameter, body, atau header tidak pernah dipercaya dan tidak pernah dipakai sebagai filter.
- **Satu titik akses data.** Semua pembacaan dan penulisan data tamu melewati lapisan akses data yang secara otomatis menambahkan filter `keluarga_id`. Query yang ditulis tanpa filter tersebut harus gagal pada peninjauan kode dan pada pengujian otomatis.
- **Tidak ada endpoint lintas keluarga.** Tidak ada endpoint — termasuk pencarian, saran otomatis, pencocokan, rangkuman, statistik, ekspor, dan pengunduhan foto — yang mengembalikan data dari lebih dari satu keluarga. Alat operasional pemilik server (Bagian 5.10) hanya mengembalikan metadata layanan dan tidak boleh dipakai untuk melihat isi data tamu keluarga mana pun.
- **Pemeriksaan kepemilikan pada setiap ID.** Setiap permintaan yang menyebut ID acara, orang, catatan, atau hasil scan wajib memeriksa bahwa baris tersebut memiliki `keluarga_id` yang sama dengan keluarga aktif; bila tidak, permintaan ditolak seolah data tidak ada.
- **Cache, log, dan antrean juga terisolasi.** Kunci cache, berkas ekspor sementara, dan log aplikasi tidak boleh memuat atau menyajikan data satu keluarga kepada keluarga lain; log tidak mencatat isi Nama, Alamat, dan Nominal secara utuh.
- **Pengujian otomatis isolasi.** Suite pengujian wajib memuat pengujian isolasi antar tenant (lihat Bagian 12) yang dijalankan pada setiap rilis.

## 10. Pencocokan nama pintar — cara kerja

Seluruh cara kerja pada bagian ini hanya berlaku **di dalam satu keluarga**. Kumpulan data yang dibandingkan selalu dibatasi lebih dulu dengan filter `keluarga_id` keluarga aktif; data keluarga lain tidak pernah masuk ke normalisasi, perhitungan skor, maupun daftar kandidat.

### 10.1 Normalisasi sebelum perbandingan

- Nama dan alamat diubah ke huruf kecil, tanda baca dihapus, dan spasi berlebih dirapikan.
- Gelar dan sapaan umum disetarakan, misalnya "Bpk.", "Bapak", "Bp." dianggap sama; hal yang sama berlaku untuk "Ibu", "Bu", "H.", dan "Hj.".
- Singkatan alamat disetarakan, misalnya "Jl.", "Jln", dan "Jalan"; "No." dan "Nomor".
- Angka alamat, seperti nomor rumah, RT, dan RW, diekstrak dan dibandingkan secara terpisah karena angka yang sama adalah sinyal kecocokan yang kuat.

### 10.2 Skor kemiripan

| Komponen | Bobot | Metode |
|---|---:|---|
| Kemiripan nama | 60% | Jaro-Winkler dan Levenshtein pada nama yang sudah dinormalisasi |
| Kemiripan alamat | 30% | Kemiripan token alamat + kecocokan angka rumah / RT / RW |
| Konteks tambahan | 10% | Kesamaan desa / kelurahan / kota bila tersedia |

### 10.3 Ambang keputusan

| Skor total | Perlakuan sistem |
|---|---|
| 90–100 | Peringatan kuat: "Kemungkinan besar orang yang sama", tombol utama adalah menautkan |
| 75–89 | Peringatan biasa: tampilkan kandidat dan minta pengguna memilih |
| Di bawah 75 | Tidak ada peringatan; data diperlakukan sebagai orang baru |

Pada semua tingkat peringatan, sistem menampilkan data lama dan data baru berdampingan beserta riwayat nominal data lama, dan pengguna yang memutuskan. Tidak ada penggabungan otomatis pada skor berapa pun.

### 10.4 Perawatan data ganda

Jika pengguna terlanjur menyimpan dua data untuk orang yang sama, menu Penggabungan Data memungkinkan dua data Orang disatukan. Seluruh Catatan Tamu dari keduanya berpindah ke data tujuan, total rangkuman dihitung ulang, dan tindakan ini dicatat di riwayat perubahan agar dapat ditelusuri. Penggabungan hanya dapat dilakukan antara dua data Orang dengan `keluarga_id` yang sama; penggabungan lintas keluarga tidak disediakan dan harus ditolak oleh sistem.

## 11. Kebutuhan non-fungsional

- **Performa:** hasil pencarian muncul dalam waktu kurang dari 1 detik untuk data hingga 10.000 tamu. Hasil OCR satu halaman ditampilkan dalam waktu kurang dari 15 detik pada koneksi seluler normal.
- **Responsif:** seluruh halaman, terutama layar scan dan preview, harus nyaman dipakai di ponsel karena foto diambil dan diperiksa dari ponsel.
- **PWA:** aplikasi dapat dipasang ke layar utama ponsel (manifest + service worker); app shell di-cache agar dibuka cepat, data tidak pernah di-cache; navigasi memakai pola "4 + Lainnya" (Bagian 6) agar muat di lebar 390px tanpa label bertabrakan.
- **Keamanan:** kata sandi disimpan dengan hash **PBKDF2-SHA-256** (600.000 iterasi, garam acak 16 byte; hash lama SHA-256 satu-pass ditingkatkan otomatis saat login berikutnya), seluruh koneksi memakai HTTPS, dan foto serta data hanya dapat diakses oleh pemilik akun dan anggota keluarga yang diundangnya, dengan hak edit ditegakkan per penginput (anggota keluarga hanya dapat mengubah data yang dia input sendiri). Token sesi dan token undangan acara hanya disimpan sebagai hash; undangan acara kedaluwarsa 30 hari. Semua API key OCR dan kunci undangan disimpan **terenkripsi AES-GCM** (format `enc:v1:`; nilai polos lama tetap dikenali), ditampilkan tersamarkan, tidak pernah ditampilkan utuh kembali setelah disimpan, dan tidak dapat diakses atau dipakai oleh akun lain — dengan peringatan pada Bagian 5.16.3: rotasi kunci pemilik memengaruhi dekripsi nilai terenkripsi. Rate limit per IP + aksi: login 10/5 menit, daftar 10/jam, scan / baca ulang draf / RSVP 30/jam, undangan publik dan dashboard 60/jam, kunci pemilik 5/menit. Berkas di `/files/` digate: foto scan dan bukti transfer membutuhkan sesi keluarga pemilik atau cookie pemilik (undangan digital tetap publik); unggahan diperiksa magic-byte JPEG/PNG; ekspor CSV dinetralisasi dari formula; `tautanPeta` hanya menerima http(s); header CSP / nosniff / X-Frame-Options aktif. Pendaftaran memakai pesan generik agar tidak membocorkan keberadaan email. Aplikasi tidak membutuhkan GPU, sehingga tidak ada biaya atau kompleksitas server GPU pada MVP.
- **Isolasi antar keluarga (tenant):** setiap keluarga adalah tenant terpisah. Setiap query data — daftar, detail, pencarian, saran otomatis, pencocokan nama pintar, rangkuman, statistik, dan ekspor — wajib difilter berdasarkan `keluarga_id` keluarga aktif yang berasal dari sesi terverifikasi, dan **tidak ada endpoint yang mengembalikan data lintas keluarga**. Percobaan akses ke ID milik keluarga lain ditolak tanpa membocorkan keberadaan data tersebut. Kebocoran data antar keluarga — dalam bentuk apa pun, termasuk satu nama, satu nominal, satu total, atau satu foto yang terlihat oleh keluarga yang salah — diperlakukan sebagai **cacat kritis (blocking)**: rilis dihentikan, perbaikan dan pengujian ulang isolasi wajib dilakukan, dan keluarga yang terdampak diberi tahu.
- **Privasi:** foto buku tamu berisi nama, alamat, dan nominal orang lain. Foto asli harus terenkripsi saat disimpan, tidak dibagikan ke pihak ketiga selain layanan OCR yang dipilih pengguna **di dalam keluarganya sendiri**, dan dapat dihapus permanen oleh pengguna setelah data dikonfirmasi. Data satu keluarga tidak pernah dipakai untuk melatih, menyarankan, mencocokkan, atau memperkaya data keluarga lain. Untuk jalur Gemini free tier, pengguna diberi tahu bahwa ketentuan free tier penyedia dapat berbeda soal penggunaan data untuk peningkatan layanan.
- **Keandalan:** data yang sudah dikonfirmasi tidak boleh hilang karena proses scan berikutnya gagal. Setiap penyimpanan bersifat transaksional.
- **Pencadangan:** tersedia ekspor manual oleh keluarga ke Excel / CSV dan PDF (Bagian 5.13), dan pencadangan otomatis basis data secara berkala pada sisi server.
- **Retensi data setelah paket berakhir:** berakhirnya masa berlaku paket — sekali pakai, bulanan, maupun 1 tahun — tidak pernah memicu penghapusan, pengarsipan yang tidak dapat diakses, atau penguncian baca atas data pengguna. Data tetap tersimpan, dapat dilihat, dicari, dan diekspor, dan dapat dipakai kembali penuh setelah reaktivasi paket (Bagian 5.15.3).
- **Pengaturan dinamis:** batas gratis, harga, masa berlaku, dan fitur premium adalah data pengaturan yang dibaca saat aplikasi berjalan, bukan konstanta di kode. Mengubahnya lewat panel pemilik tidak memerlukan pembangunan ulang atau rilis ulang, dan setiap perubahan tercatat di riwayat pengaturan.
- **Batas akses pemilik aplikasi:** seluruh fasilitas pemilik (Bagian 5.15 dan 5.16) hanya dapat diakses akun pemilik aplikasi, hanya menampilkan metadata layanan, dan setiap tindakan pemilik yang mengubah akun, paket, key server, atau pengaturan wajib tercatat dengan pelaku, waktu, sasaran, dan alasan. Akses dukungan ke isi data keluarga hanya ada dalam jendela Persetujuan Akses Dukungan yang disetujui pemilik akun (Bagian 5.16.7) dan berakhir otomatis.
- **Perlindungan kuota OCR server:** pemakaian key server dibatasi per keluarga dan dipantau agregatnya; kebocoran key server ditangani dengan rotasi key, dan rotasi tidak boleh mengganggu scan yang sedang berjalan lebih dari jeda singkat yang diumumkan bila perlu.
- **Aksesibilitas dasar:** ukuran huruf pada tabel preview dapat dibaca di layar kecil, dan status warna pada baris bermasalah selalu disertai label teks, bukan hanya warna.

## 12. Kriteria penerimaan

- Pengguna dapat membuat acara, memindai satu halaman buku tamu tulisan tangan, melihat preview, mengoreksi minimal satu baris, mengonfirmasi, dan data tersebut muncul pada pencarian.
- Pencarian nama dengan ejaan yang sedikit berbeda tetap menampilkan orang yang dimaksud.
- Saat data scan memiliki nama dan alamat dengan skor kecocokan 75 atau lebih terhadap data lama, peringatan pencocokan muncul sebelum penyimpanan selesai.
- Rangkuman satu orang yang tercatat pada dua acara berbeda menampilkan kedua rincian acara dan total yang benar dari penjumlahan keduanya.
- Data draf yang belum dikonfirmasi tidak muncul pada pencarian dan tidak dihitung pada rangkuman.
- Nominal yang tidak terbaca OCR tampil kosong dan bertanda periksa, bukan terisi angka tebakan.
- Pendaftar paket gratis dapat menyimpan API key miliknya sendiri di menu Pengaturan untuk Datalab/Chandra dan untuk Gemini AI Studio (serta opsional Google Vision); setiap key tersimpan terenkripsi, tampil tersamarkan, hanya dipakai untuk scan akunnya sendiri, dan tidak dapat diakses oleh akun lain.
- Pengguna paket berbayar / premium dapat langsung menjalankan scan tanpa mengisi API key apa pun, karena key diaturkan oleh pemilik server, dan key milik pemilik server tersebut tidak tampil di halaman mana pun yang dapat diakses pengguna.
- Sistem menghitung halaman scan per keluarga, menampilkan sisa batas gratisnya, dan menolak scan baru setelah batas gratis terlampaui sampai pengguna beralih ke paket berbayar — sementara data yang sudah tersimpan tetap dapat dicari, diedit, dirangkum, dan diekspor.
- Pemilik aplikasi dapat mengubah batas gratis scan, harga paket, masa berlaku paket, dan daftar fitur premium dari panel pengaturan pemilik tanpa mengubah kode, dan halaman paket yang dilihat pengguna menampilkan nilai terbaru tersebut; paket yang sudah aktif tetap memakai harga dan masa berlaku saat pembeliannya terverifikasi.
- Pengguna dapat membeli paket dengan transfer bank: aplikasi menampilkan instruksi transfer dari pengaturan pemilik, pengguna menandai sudah ditransfer, paket tidak aktif selama statusnya menunggu verifikasi, dan paket baru aktif setelah pemilik aplikasi memverifikasi manual pembayaran tersebut; pembayaran yang ditolak tidak mengaktifkan paket dan pengguna menerima alasannya.
- Sistem menawarkan paket sekali pakai per acara, paket bulanan, dan paket 1 tahun secara berdampingan, masing-masing dengan masa berlaku sesuai pengaturan pemilik, dan menampilkan paket aktif beserta tanggal berakhirnya kepada pengguna.
- Setelah masa berlaku paket — termasuk langganan 1 tahun — habis, akses premium berhenti tetapi seluruh data pengguna tetap tersimpan dan tidak terhapus: data tetap dapat dilihat, dicari, dan diekspor, dan setelah pengguna berlangganan lagi dan pembayarannya terverifikasi, paket aktif kembali atas data lama yang sama tanpa impor ulang.
- Keluarga dapat mengekspor datanya sendiri ke Excel dan ke PDF, dan berkas hasil ekspor hanya berisi data keluarga tersebut.
- Pemilik acara dapat membuat tautan undangan anggota untuk satu acara; calon anggota yang membuka tautan dan login menerima notifikasi "Anda terundang sebagai anggota keluarga [nama keluarga] untuk acara [nama acara]", data acara tersebut baru tampil setelah ia menekan Gabung, undangan tersebut tidak membuka acara lain milik keluarga yang sama, dan acara milik calon anggota sendiri pada keluarganya sendiri tetap terpisah dari acara yang ia bantu.
- Scan berjalan tanpa GPU di sisi aplikasi, dengan Datalab / Chandra sebagai jalur utama dan Gemini AI Studio sebagai fallback otomatis bila key cadangan diisi.
- Jika pendaftar belum mengisi API key apa pun atau semua key-nya tidak valid, scan tidak dapat dijalankan, aplikasi menampilkan panduan pengisian di Pengaturan, dan input manual tetap dapat digunakan.
- Pengguna dapat menambahkan data tamu secara manual di dalam acara tanpa scan dan tanpa API key, dengan hanya mengisi Nama, Alamat, dan Nominal — tanpa penanda sumber, tanpa nama bank, tanpa tanggal, tanpa catatan, dan tanpa lampiran bukti transfer; formulir manual tidak menawarkan unggahan atau scan bukti transfer.
- Entri manual untuk pemberian lewat transfer bank muncul pada pencarian, memicu peringatan pencocokan nama pintar bila skornya 75 atau lebih terhadap data lama, dan ikut terhitung pada total rangkuman orang dan acara yang sama seperti data hasil scan.
- Pengguna dapat mengoreksi entri manual sebelum disimpan, serta mengedit nominal yang sudah masuk dan menghapus data sesudah disimpan, dan total rangkuman berubah mengikuti koreksi atau penghapusan tersebut.
- Pemilik akun dapat mengedit dan menghapus semua data, termasuk data yang diinput anggota keluarga. Anggota keluarga yang masuk dengan akunnya sendiri dapat menambah data, dan dapat mengedit serta menghapus data yang dia input sendiri, tetapi tombol / akses edit dan hapus untuk data milik orang lain tidak tersedia baginya dan percobaan mengubah data orang lain ditolak oleh sistem.
- **Pengujian isolasi antar keluarga (wajib, blocking):** dengan dua keluarga uji (Keluarga A dan Keluarga B) yang masing-masing memiliki acara, tamu, dan nominal — termasuk satu tamu dengan nama dan alamat yang identik di kedua keluarga — seluruh pengujian berikut harus lulus sebelum rilis:
  - Daftar acara, daftar tamu, dan detail orang Keluarga A tidak pernah menampilkan satu pun data Keluarga B, dan sebaliknya.
  - Pencarian nama dan alamat identik tersebut hanya mengembalikan data keluarga yang sedang aktif, dan saran otomatis pencarian berperilaku sama.
  - Pencocokan nama pintar saat menyimpan data baru di Keluarga A tidak memunculkan kandidat dari Keluarga B, meskipun skor kemiripannya 100.
  - Menu Rangkuman Keluarga A hanya menotalkan acara dan nominal Keluarga A; totalnya tidak berubah ketika data Keluarga B ditambah, diubah, atau dihapus.
  - Membuka URL / memanggil endpoint dengan ID acara, orang, catatan, hasil scan, atau foto milik Keluarga B saat masuk sebagai Keluarga A ditolak tanpa menampilkan satu field pun dan tanpa membocorkan apakah ID tersebut ada.
  - Ekspor Excel / CSV / PDF Keluarga A hanya berisi data Keluarga A.
  - Anggota keluarga yang hanya diundang oleh Keluarga A tidak dapat mengakses Keluarga B dengan cara apa pun; pemilik akun Keluarga A tidak dapat melihat Keluarga B.
  - Bila satu pengujian isolasi di atas gagal, temuan tersebut dicatat sebagai **cacat kritis (blocking)**: rilis tidak boleh dilanjutkan sampai kebocoran diperbaiki dan seluruh pengujian isolasi diulang dan lulus.
- Dashboard pemilik menampilkan jumlah keluarga terdaftar dan aktif, paket aktif / hampir habis / berakhir, jumlah pembayaran menunggu verifikasi, total scan bulan berjalan (dirinci key server dan key pengguna sendiri), serta pemakaian dan sisa kuota OCR server — dan pada pengujian, tidak satu pun halaman dashboard menampilkan nama tamu, alamat, nominal pemberian, foto, atau rangkuman keluarga mana pun.
- Pemilik dapat menonaktifkan sementara satu akun keluarga yang menyalahgunakan layanan dengan alasan tercatat: akun tersebut tidak dapat masuk selama penonaktifan, datanya tidak terhapus, pemilik dapat mengaktifkan kembali akun tersebut, dan halaman kelola pengguna tidak menampilkan isi data keluarga tersebut; pemilik juga dapat melihat status paket tiap keluarga dan memicu pengaturan ulang akses akun.
- Pemilik dapat melihat pemakaian key Chandra / Gemini milik server per keluarga dalam angka halaman / request, menetapkan batas pemakaian per keluarga dan membuktikan bahwa keluarga yang mencapai batasnya berhenti memakai key server tanpa memengaruhi scan keluarga lain, serta mengganti key server dengan key baru yang tervalidasi sementara key lama berhenti bekerja dan key tidak tampil utuh di halaman pengguna mana pun.
- Pemilik dapat memberi paket gratis percobaan, memperpanjang paket, dan membatalkan paket disertai pencatatan pengembalian dana — setiap tindakan meminta keluarga sasaran dan alasan, tercatat dengan pelaku dan waktunya, mengaktifkan / mengubah paket sesuai tindakan, dan tidak mengubah isi data keluarga sasaran; data keluarga yang paketnya dibatalkan tetap tersimpan.
- Pemilik dapat mengirim pengumuman yang tampil sebagai pemberitahuan di dalam aplikasi hanya untuk sasaran yang dipilih (semua keluarga, paket tertentu, atau keluarga tertentu) pada rentang tanggal yang diatur, dan pengguna di luar sasaran tidak melihat pengumuman tersebut.
- Laporan pemilik menampilkan rekap pemasukan dari pembayaran terverifikasi per periode dan per paket dengan pembayaran ditolak dan pengembalian dana terpisah, paket paling laku, serta keluarga aktif dan baru per bulan; angka nominal pada laporan adalah harga paket, dan laporan tidak memuat nominal pemberian tamu atau isi data keluarga mana pun.
- Pengguna dapat membuat tiket bantuan dan menerima balasan pemilik di dalam aplikasi, dan tiket tersebut tidak terlihat oleh keluarga lain. Pada pengujian dukungan: pemilik tidak dapat melihat isi data keluarga pelapor sebelum persetujuan diberikan; setelah pemilik akun menyetujui permintaan di dalam tiket, akses hanya berlaku untuk keluarga dan tiket tersebut selama jangka waktu yang dinyatakan, berakhir otomatis setelahnya, dan persetujuan serta aksesnya tercatat; bila persetujuan ditolak, pemilik tetap dapat membalas tiket hanya berdasarkan uraian pengguna dan metadata layanan.
- Keluarga pengguna baru dapat mendaftar secara mandiri pada layanan pemilik server, langsung memperoleh tenant keluarganya sendiri dengan data kosong, dan memakai fitur MVP tanpa melihat data keluarga yang sudah terdaftar sebelumnya.
- Aplikasi dapat dipasang sebagai PWA dari peramban ponsel (manifest + service worker terdaftar; ikon tampil; data tidak di-cache).
- Kunci pemilik dikirim lewat body POST `/pemilik`, bukan query URL; satu gerbang login di depan membuka semua menu yang relevan tanpa kartu login per menu; kunci yang benar tidak pernah menampilkan "kunci tidak cocok" palsu, dan kunci yang salah tetap ditolak; sesi kedaluwarsa menampilkan pesan yang jelas dan mengarahkan ke Masuk.
- Pemilik dapat menghapus satu keluarga dengan pengaman: Keluarga Utama (id 1) ditolak, keluarga berpaket aktif ditolak, penghapusan membutuhkan ketik nama persis dan alasan, dan setelah penghapusan tidak ada baris yatim dari keluarga tersebut.
- Kuota scan gratis bersifat seumur hidup: keluarga yang mencapai 1.000 scan ditolak gate-nya sebelum panggilan OCR; baca ulang draf tidak menambah hitungan; membuang draf mengembalikan kuota; pesan kuota habis menampilkan tombol "Lihat Paket" yang membuka seksi Paket Berbayar; teks pemakaian memakai "(total)".
- Undangan digital: tamu membuka tautan langsung `/u/<KODE>` tanpa mengetik kode; kode baru mengikuti judul acara; daftar tamu dapat ditempel sekaligus; jawaban RSVP tersimpan di perangkat tamu dan tidak tertimpa oleh jawaban tamu lain; tamu baru dari tautan umum dibatasi 20 per undangan.
- Endpoint `GET /api/ringkasan-dashboard` mengembalikan agregat saja, menolak tanpa header kunci pemilik yang benar (403), dan tidak memuat data per tamu.
- Pemilik dapat menonaktifkan satu penyedia OCR dan scan berikutnya melewati penyedia tersebut; dengan Datalab dinonaktifkan, scan memakai Gemini dan berhasil; nama model Gemini yang dipakai tercatat di log server.
- Alat operasional pemilik server — termasuk panel pengaturan paket (Bagian 5.15) dan seluruh fasilitas pemilik pada Bagian 5.16 — tidak menampilkan isi Nama, Alamat, Nominal, foto, atau rangkuman keluarga mana pun pada pengujian akses operator, di luar akses dukungan yang disetujui pada Bagian 5.16.7.
- **Kriteria undangan digital berlaku pada rilis Versi 2.0, bukan pada penerimaan MVP:** pengguna dapat membuat undangan dari template pemilik server, membagikan tautannya lewat WhatsApp, tamu yang membuka tautan **tanpa login dan tanpa akun CATETAMU** hanya melihat isi undangan (tanpa nominal atau riwayat apa pun) dan dapat memberi RSVP, RSVP tercatat pada daftar tamu undangan acara tersebut, dan setelah acara Catatan Tamu yang cocok tertaut ke tamu undangan pada acara dan keluarga yang sama — sementara RSVP saja tidak menambah catatan atau total rangkuman apa pun.

## 13. Metrik sukses

| Metrik | Target awal |
|---|---|
| Akurasi nama hasil OCR sebelum koreksi | Minimal 85% baris benar pada foto yang jelas |
| Waktu rata-rata memproses satu halaman | Kurang dari 1 menit, termasuk koreksi pengguna |
| Keberhasilan pencarian | Pengguna menemukan orang yang dicari pada 3 hasil teratas |
| Ketepatan rangkuman | 100% total sesuai penjumlahan data terkonfirmasi |
| Peringatan ganda yang tepat | Minimal 80% peringatan memang orang yang sama menurut pengguna |
| Kebocoran data antar keluarga | 0 kejadian — satu kejadian saja adalah cacat kritis (blocking) |
| Data terhapus karena paket berakhir | 0 kejadian — berakhirnya paket, termasuk langganan 1 tahun, tidak boleh menghapus data apa pun |

## 14. Saran dan masukan untuk aplikasi

Saran berikut berasal dari kebutuhan penggunaan nyata di lapangan. Saran ini tidak membebani MVP, tetapi sangat meningkatkan nilai aplikasi bila ditambahkan bertahap:

- **Scan multi-halaman dalam satu sesi.** Buku tamu acara besar bisa belasan halaman. Mode kamera berurutan yang langsung mengantrekan halaman berikutnya membuat pencatatan jauh lebih cepat daripada mengunggah satu per satu.
- **Mode koreksi cepat di ponsel.** Pada preview, sediakan navigasi baris bermasalah saja — lompat dari baris bertanda kuning / merah ke baris berikutnya — agar pengguna tidak perlu menggulir seluruh tabel.
- **Ekspor dan impor Excel / CSV, serta ekspor PDF (ekspor sudah masuk MVP, lihat Bagian 5.13).** Banyak keluarga sudah memiliki catatan lama dalam spreadsheet. Impor mempercepat adopsi, dan ekspor ke Excel / PDF menjadi cadangan sekaligus bahan laporan keluarga yang dapat dibagikan.
- **Pengingat timbal-balik.** Saat pengguna mencatat undangan masuk dari seseorang, tampilkan ringkasan riwayat orang tersebut di satu kartu, termasuk saran nominal balasan yang setara dengan total atau pemberian terakhirnya. Keputusan tetap di tangan pengguna.
- **Catatan bentuk pemberian non-uang (ide masa depan, bukan MVP).** Sebagian tamu memberi barang atau amplop tanpa nominal jelas. Bila kelak dibutuhkan, field catatan bebas opsional dapat dipertimbangkan di luar tiga field inti — untuk MVP, entri manual tetap hanya Nama, Alamat, dan Nominal tanpa kolom tambahan.
- **Statistik sederhana per acara.** Grafik jumlah tamu dan rata-rata nominal per jenis acara membantu pengguna memperkirakan acara berikutnya, misalnya perkiraan jumlah amplop dan kisaran nominal.
- **Berbagi akses keluarga (sudah masuk MVP).** Acara pesta biasanya urusan keluarga besar. Akses bersama dengan peran pemilik dan anggota keluarga — anggota hanya dapat mengubah data yang dia input sendiri — mencegah data tersebar di banyak ponsel. Lihat Bagian 4.1 dan FR-30 / FR-31.
- **Isolasi antar keluarga (sudah masuk MVP, bukan saran tambahan).** Karena aplikasi dapat dipakai banyak keluarga, setiap keluarga adalah tenant terpisah dan datanya tidak boleh tercampur dengan keluarga lain dalam tampilan, pencarian, pencocokan, maupun total. Lihat Bagian 5.9, FR-32 sampai FR-35, dan pengujian isolasi wajib pada Bagian 12.
- **Undangan digital (Versi 2.0 — sudah selesai dan live).** Template dari pemilik server, tautan undangan, pengiriman lewat WhatsApp, daftar tamu undangan, dan RSVP yang terhubung ke pencatatan buku tamu setelah acara memberi nilai besar karena pengguna tidak menyusun daftar tamu dua kali. Ruang lingkupnya sudah ditetapkan pada Bagian 5.11 agar tidak melebar ke pembayaran atau amplop digital.
- **Pengaturan paket dinamis, pembayaran transfer, dan retensi data (sudah masuk MVP).** Pemilik aplikasi mengatur batas gratis, harga, masa berlaku, dan fitur premium dari panel pemilik tanpa mengubah kode; pembayaran via transfer bank dengan verifikasi manual; masa berlaku ada yang sekali pakai per acara, bulanan, dan 1 tahun; dan data pengguna tetap tersimpan setelah paket habis. Lihat Bagian 5.15 dan FR-45 sampai FR-49.
- **Fasilitas pemilik aplikasi (sudah masuk MVP).** Dashboard pemilik yang lengkap, kelola pengguna / keluarga, kelola API key server dengan batas per keluarga, tindakan paket manual, pengumuman ke pengguna, laporan pemilik, dan bantuan / dukungan dengan persetujuan pemilik akun memberi pemilik alat untuk menjalankan layanan sehari-hari tanpa melihat isi data keluarga. Lihat Bagian 5.16 dan FR-50 sampai FR-56.
- **Mode hemat kuota OCR.** Tampilkan sisa kuota / pemakaian OCR dari akun penyedia milik pengguna itu sendiri (Datalab, Gemini, atau Vision sesuai yang dipakai), kompres foto secara aman sebelum dikirim ke layanan OCR, dan tawarkan pemrosesan ulang hanya untuk baris yang gagal, bukan seluruh halaman.
- **Cadangan dan hapus foto asli.** Setelah data dikonfirmasi, tawarkan penghapusan foto asli secara otomatis untuk melindungi privasi tamu dan menghemat penyimpanan.
- **Contoh foto yang baik.** Pada layar scan pertama, tampilkan panduan singkat memfoto buku tamu: cahaya cukup, foto tegak lurus, satu halaman penuh dalam bingkai. Panduan ini menaikkan akurasi OCR lebih murah daripada teknologi tambahan apa pun.

## 15. Roadmap rilis

| Tahap | Isi | Fokus |
|---|---|---|
| MVP | Layanan pemilik server untuk banyak keluarga dengan isolasi tenant penuh (Bagian 5.9 dan 5.10), akun dengan peran pemilik dan anggota keluarga (anggota hanya dapat mengubah data yang dia input sendiri), paket gratis dan berbayar / premium (Bagian 5.12) — pada paket gratis, pengaturan API key per-akun pendaftar di menu Pengaturan untuk Datalab/Chandra dan Gemini AI Studio (opsional Google Vision); pada paket berbayar, API key diaturkan pemilik server — panel pengaturan paket dinamis untuk pemilik aplikasi, pembayaran paket via transfer bank dengan verifikasi manual, masa berlaku paket sekali pakai per acara / bulanan / 1 tahun, dan retensi data setelah paket habis (Bagian 5.15), undangan anggota keluarga lewat tautan per acara dengan notifikasi dan tombol Gabung (Bagian 5.14), ekspor data keluarga ke Excel / PDF (Bagian 5.13), tujuh fasilitas pemilik aplikasi — dashboard pemilik lengkap, kelola pengguna / keluarga, kelola API key server dan batas per keluarga, perpanjang / beri paket manual, pengumuman ke pengguna, laporan pemilik, dan bantuan / dukungan dengan persetujuan pemilik akun (Bagian 5.16), manajemen acara, scan OCR tulisan tangan tanpa GPU (Chandra utama, Gemini cadangan, Vision opsi terakhir, Tesseract darurat), preview dan konfirmasi, tambah data manual yang hanya berisi Nama, Alamat, dan Nominal (untuk transfer bank pemberian tamu, cukup ketik manual — tanpa penanda sumber dan tanpa bukti transfer), edit nominal yang sudah masuk, pencarian nama dan alamat, pencocokan nama pintar, rangkuman per orang dan per acara | Membuktikan alur foto sampai total rangkuman berjalan benar tanpa GPU, termasuk pemberian yang tidak tercatat di buku tamu fisik, pada layanan yang dipakai banyak keluarga tanpa data tercampur |
| Versi 1.1 | Scan multi-halaman, penanda skor kepercayaan, peringatan kualitas foto, ekspor / impor Excel dan CSV, penggabungan data ganda | Kecepatan pencatatan acara besar dan perawatan data |
| Versi 1.2 | Dashboard statistik, pengingat timbal-balik, pengelolaan kuota OCR | Nilai tambah untuk pengguna yang acaranya berulang |
| Versi 2.0 | **Undangan digital — SELESAI dan live (Desember 2026),** dengan opsi gratis dan premium, ruang lingkup Bagian 5.11 (tamu membuka undangan dan memberi RSVP tanpa login): template undangan, tautan undangan langsung `/u/<KODE>` dengan kode mengikuti judul acara, pengiriman lewat WhatsApp, daftar tamu undangan (termasuk Tempel daftar tamu), RSVP / konfirmasi kehadiran dengan jawaban tersimpan di perangkat tamu dan guard anti-timpa, dan keterhubungan dengan pencatatan buku tamu dan nominal setelah acara. Belum dikerjakan dari baris ini: evaluasi ulang self-host PaddleOCR-VL / GLM-OCR bila GPU tersedia dan volume besar (TrOCR sudah diuji dan dinyatakan tidak layak, Bagian 9.3), aplikasi pendamping seluler, mode luring dengan sinkronisasi | Menutup sisi sebelum acara (mengundang dan RSVP) dan menghubungkannya dengan sisi setelah acara (buku tamu dan nominal), tanpa mengubah MVP |

## 16. Risiko dan mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Tulisan tangan sulit dibaca OCR | Data salah masuk | Preview wajib dengan koreksi mudah, penanda skor rendah, larangan menebak nominal |
| Nama tamu sangat mirip satu sama lain | Salah taut ke orang lain | Peringatan selalu meminta keputusan pengguna, tampilkan alamat dan riwayat lengkap |
| Kuota gratis OCR akun pengguna habis | Scan akun tersebut tidak dapat diproses lewat penyedia itu sampai kuotanya pulih | Indikator pemakaian per akun, fallback otomatis ke penyedia cadangan yang key-nya sudah diisi pengguna itu sendiri (Chandra → Gemini → Vision), antrean draf; tidak ada peminjaman kuota atau API key dari akun lain |
| Gemini mengarang hasil pada tulisan yang tidak jelas | Nominal atau nama salah masuk | Preview dan konfirmasi wajib, nominal tidak pernah ditebak dan dikosongkan bila ragu, Chandra sebagai jalur utama yang risikonya lebih kecil |
| Foto buku tamu bocor | Privasi tamu terganggu | Enkripsi penyimpanan, kontrol akses per akun, opsi hapus foto setelah konfirmasi |
| Pengguna berhenti di tengah koreksi preview | Data menggantung sebagai draf | Draf tersimpan otomatis dan dapat dilanjutkan dari daftar scan terakhir |
| Data antar keluarga tercampur pada layanan bersama | Kepercayaan seluruh pengguna hilang; cacat kritis (blocking) | Filter `keluarga_id` wajib di lapisan akses data, tidak ada endpoint lintas keluarga, pengujian isolasi wajib pada setiap rilis (Bagian 5.9, 9.6, dan 12) |
| Pemilik server dapat melihat isi data keluarga pengguna | Privasi keluarga pengguna terganggu dan model layanan kehilangan kepercayaan | Alat operasional hanya menampilkan metadata layanan, akses data pengguna hanya atas persetujuan pemilik akun keluarga tersebut dan dicatat (Bagian 5.10 dan FR-37) |
| Tautan undangan digital tersebar ke orang yang tidak diundang (Versi 2.0) | Orang luar melihat detail acara | Token tautan acak dan ter-hash, dapat dinonaktifkan pengguna, halaman undangan hanya menampilkan isi undangan tanpa nominal, riwayat, atau data lain, dan tamu memang tidak memerlukan login sehingga isi undangan diperlakukan sebagai isi yang dibagikan (Bagian 5.11) |
| Tautan undangan anggota keluarga tersebar ke orang yang salah | Orang yang tidak dikehendaki dapat meminta bergabung ke satu acara | Tautan per acara, dapat dinonaktifkan / dibuat ulang pemilik, membuka tautan tidak membuka data apa pun, calon anggota wajib login dan pemilik menerima / mengetahui keanggotaan yang bergabung, dan akses hanya berlaku untuk acara tersebut serta dapat dicabut kapan saja (Bagian 5.14) |
| Batas halaman scan gratis terlampaui di tengah musim acara | Pengguna tidak dapat scan halaman berikutnya | Indikator sisa halaman dan peringatan sebelum batas tercapai, jalur beralih ke paket berbayar tanpa mengubah data, dan tambah data manual tetap dapat dipakai tanpa batas scan (Bagian 5.12) |
| Verifikasi manual pembayaran transfer terlambat atau dana tidak ditemukan | Paket pengguna belum aktif padahal acara sudah dekat, atau paket aktif untuk pembayaran yang sebenarnya tidak masuk | Status *menunggu verifikasi* tampil jelas tanpa janji aktivasi seketika, antrean verifikasi di panel pemilik, keterangan / kode pembayaran agar transfer mudah dikenali, penolakan wajib disertai alasan, dan paket hanya aktif setelah pemilik memeriksa dana masuk di banknya (Bagian 5.15.2) |
| Pengguna mengira datanya terhapus saat paketnya habis | Kepercayaan hilang dan pengguna berhenti berlangganan | Aturan retensi dinyatakan eksplisit di PRD dan di aplikasi: paket habis hanya menghentikan akses premium, data tetap tersimpan dan tetap dapat dilihat, dicari, dan diekspor, termasuk setelah langganan 1 tahun berakhir, dan reaktivasi mengembalikan akses atas data yang sama (Bagian 5.15.3) |
| API key server bocor atau kuota server habis | Pengguna berbayar tidak dapat scan, atau biaya penyedia membengkak | Key server terenkripsi dan tersamarkan, rotasi key dari panel pemilik (Bagian 5.16.3), dashboard memperingatkan kuota yang menipis, dan tidak ada key server yang ditampilkan kepada pengguna |
| Satu keluarga menghabiskan kuota OCR server | Keluarga berbayar lain terganggu scan-nya | Batas pemakaian key server per keluarga pada Bagian 5.16.3, pemakaian per keluarga terlihat di panel pemilik, dan batas paket pada Bagian 5.12 tetap berlaku di atasnya |
| Tidak ada batas agregat kuota Datalab pemilik | 40 keluarga × 1.000 scan gratis menghabiskan jatah ~40.000 halaman Datalab; setelah itu semua keluarga gagal scan meski kuota gratisnya tersisa | Keputusan desain yang dicatat (Bagian 19): pantau pemakaian total di dashboard pemilik; bila mendekati habis, pemilik menambah kuota / mengganti key / menurunkan batas gratis — batas agregat otomatis belum dibangun |
| Nama model Gemini berubah / pensiun | Scan lewat Gemini gagal 404 seperti pada Juni–Desember 2026 | Resolusi model per scan lewat ListModels (Bagian 9.3) + daftar cadangan + log nama model per percobaan |
| Rotasi kunci pemilik merusak dekripsi | Kunci OCR dan kunci undangan terenkripsi tidak dapat dibuka setelah kunci pemilik dirotasi | Sebelum rotasi, kembalikan nilai lama dulu atau simpan ulang kunci OCR dan buat ulang tautan digital (Bagian 5.16.3) |
| Harga paket dan rekening masih dummy | Pengguna membayar ke rekening dummy / harga yang salah bila penjualan dibuka | Harga dan rekening wajib diganti pemilik dengan nilai asli sebelum penjualan nyata (Bagian 19); pembelian dengan harga kosong ditolak saat persetujuan |
| Cookie pemilik stateless | Cookie pemilik tidak dapat dicabut per perangkat; bila bocor, berlaku sampai kedaluwarsa | Keputusan yang ditunda (Bagian 19): "Keluar dari semua perangkat lain" hanya mencabut sesi keluarga; rotasi kunci pemilik sebagai jalan darurat — dengan konsekuensi enkripsi di atas |
| Pemilik melihat data keluarga lewat jalur dukungan tanpa izin | Privasi keluarga terganggu dan kepercayaan layanan hilang | Akses dukungan hanya atas persetujuan pemilik akun di dalam tiket, terbatas pada keluarga, tiket, dan jangka waktu tersebut, berakhir otomatis, dan tercatat (Bagian 5.16.7); tanpa persetujuan pemilik hanya memakai uraian pengguna dan metadata layanan |
| Pengumuman / penonaktifan akun disalahgunakan atau salah sasaran | Pengguna yang tidak bersalah terganggu atau kehilangan akses sementara | Sasaran pengumuman dipilih eksplisit dan tercatat, penonaktifan wajib beralasan dan dapat dibatalkan dengan mengaktifkan kembali akun, dan data akun yang dinonaktifkan tidak dihapus (Bagian 5.16.2 dan 5.16.5) |
| Perubahan pengaturan paket membingungkan pengguna yang sedang berlangganan | Harga / masa berlaku paket aktif berubah di tengah jalan | Harga dan masa berlaku disalin ke Paket Keluarga saat pembelian terverifikasi dan tidak diubah surut oleh perubahan pengaturan; perubahan hanya berlaku untuk pembelian berikutnya dan tercatat di riwayat pengaturan (Bagian 5.15.1) |

## 17. Pertanyaan terbuka sebelum pengembangan

- Format buku tamu di lapangan: apakah umumnya berbentuk tabel dengan kolom Nama, Alamat, Nominal yang konsisten, atau daftar bebas? Contoh foto nyata buku tamu perlu dikumpulkan untuk menguji penguraian kolom.
- Apakah nominal selalu tertulis angka, atau sering tertulis kata, misalnya "seratus ribu"? Jawabannya menentukan prioritas normalisasi nominal pada pipeline OCR.

Keputusan yang sudah final dan bukan lagi pertanyaan terbuka: (1) OCR berjalan **tanpa GPU** — jalur utama Datalab / Chandra API, cadangan Gemini AI Studio, opsi terakhir Google Cloud Vision, dan Tesseract CPU lokal hanya sebagai fallback darurat; PaddleOCR-VL dan GLM-OCR dicoret untuk MVP karena tetap butuh GPU, dan dicatat untuk Versi 2.0. (2) Kredensial OCR **dibedakan berdasarkan paket**: pengguna **paket gratis** mengatur API key-nya masing-masing di dalam aplikasi, di menu Pengaturan akunnya sendiri — untuk Datalab/Chandra dan untuk Gemini AI Studio, serta opsional Google Vision — memakai akun penyedia miliknya sendiri dan kuota gratis akunnya sendiri; pengguna **paket berbayar / premium tidak mengisi key apa pun, karena pemilik server yang mengaturkannya** secara terpusat. Desain menu Pengaturan kredensial dan indikator kuota mengikuti keputusan ini (lihat Bagian 5.8, 5.12, dan 9.3). (3) Tambah data manual **hanya berisi Nama, Alamat, dan Nominal** — tanpa penanda sumber, tanpa nama bank, tanpa tanggal khusus, dan tanpa catatan / bukti; untuk transfer bank cukup ketik manual, dan bukti transfer tidak diunggah, tidak disimpan, dan tidak dipindai karena masuk ke bank. (4) **Peran akun keluarga berlaku sejak MVP**: pemilik akun dapat melakukan semuanya, anggota keluarga (akun keluarga lain yang diundang) hanya dapat mengubah dan menghapus data yang dia input sendiri. (5) **Isolasi antar keluarga berlaku sejak MVP dan bersifat final**: setiap keluarga adalah tenant terpisah, setiap query difilter `keluarga_id`, tidak ada endpoint lintas keluarga, pengujian isolasi wajib lulus, dan kebocoran antar keluarga adalah cacat kritis (blocking) (lihat Bagian 5.9, 9.6, dan 12). (6) **Model layanannya adalah layanan pemilik server**: pemilik server menyediakan CATETAMU ke banyak keluarga pengguna, keluarga pengguna mendaftar dan memakai fitur sesuai akun keluarganya dengan data yang terisolasi, dan pemilik server tidak melihat isi data keluarga pengguna melalui aplikasi (lihat Bagian 5.10). (7) **Undangan digital Versi 2.0 sudah dibangun dan live** (semula direncanakan sebagai pengembangan lanjutan, bukan MVP): template dari pemilik server, tautan undangan, pengiriman lewat WhatsApp, daftar tamu undangan, dan RSVP yang terhubung dengan pencatatan buku tamu dan nominal setelah acara, dengan ruang lingkup pada Bagian 5.11 — keputusan ini tidak mengubah ruang lingkup MVP buku tamu. (8) **Nama aplikasinya adalah CATETAMU**, dipakai pada judul produk, aplikasi, dashboard, dan undangan digital. (9) **Harga dan langganan memakai opsi gratis dan premium** (Bagian 5.12): untuk undangan digital ada opsi gratis dan premium; untuk scan buku tamu, halaman scan gratis adalah 1.000 halaman per keluarga, seumur hidup (Bagian 5.12) — dan halaman berikutnya berbayar. Harga rupiahnya sendiri tidak dikunci: harga diatur secara dinamis oleh pemilik aplikasi (lihat keputusan 13). (10) **Undangan anggota keluarga dilakukan lewat tautan, per acara** (Bagian 5.14): calon anggota membuka tautan, login, menerima notifikasi "Anda terundang sebagai anggota keluarga A untuk acara tersebut", menekan Gabung, lalu data acara tersebut tampil untuknya; anggota tersebut tetap dapat membuat acara sendiri pada keluarganya sendiri, dan acara miliknya sendiri terpisah penuh dari acara yang ia bantu. (11) **Undangan digital adalah undangan acara untuk tamu, sehingga tamu tidak perlu login** dan tidak perlu memiliki akun CATETAMU untuk membuka undangan maupun memberi RSVP. (12) **Keluarga boleh mengunduh / mengekspor datanya sendiri**, antara lain ke Excel dan PDF (Bagian 5.13), sebagai cadangan dan laporan, dengan tetap mengikuti isolasi antar keluarga. (13) **Pengaturan paket bersifat dinamis dan dikelola pemilik aplikasi** (Bagian 5.15): pemilik aplikasi memiliki panel pengaturan untuk mengubah batas gratis scan, harga paket, masa berlaku, dan fitur premium tanpa mengubah kode; perubahan berlaku untuk pembelian berikutnya dan tidak mengubah paket yang sudah aktif secara surut. (14) **Cara pembayaran paket adalah transfer bank dengan verifikasi manual oleh pemilik aplikasi**: pengguna mentransfer ke rekening yang diatur pemilik, menandai sudah ditransfer, dan paket hanya aktif setelah pemilik memeriksa dana masuk dan menyetujui verifikasi. (15) **Masa berlaku paket bersifat dinamis**: tersedia paket sekali pakai per acara untuk acara yang hanya dipakai satu kali, paket bulanan, dan paket 1 tahun, dengan lama masing-masing diatur pemilik di panel pengaturan. (16) **Data pengguna tetap tersimpan dan tidak terhapus setelah masa berlaku paket habis — termasuk langganan 1 tahun**: yang berhenti hanyalah akses premium; data tetap dapat dilihat, dicari, dan diekspor, dan berlangganan lagi mengaktifkan kembali paket atas data lama yang sama. (17) **Pemilik aplikasi memiliki tujuh fasilitas lengkap yang hanya berisi metadata layanan** (Bagian 5.16): dashboard pemilik (jumlah keluarga, paket aktif / hampir habis, pembayaran menunggu verifikasi, total scan bulan ini, dan pemakaian kuota OCR server), kelola pengguna / keluarga (nonaktifkan sementara, atur ulang akses, status paket — tanpa melihat isi data), kelola API key server (pemakaian per keluarga, rotasi key, batas per keluarga), perpanjang / beri paket manual (percobaan gratis, perpanjangan, pembatalan dan pengembalian dana), pengumuman ke pengguna, laporan pemilik (pemasukan transfer, paket paling laku, keluarga aktif per bulan), dan bantuan / dukungan — dengan aturan bahwa data keluarga hanya dapat dilihat untuk dukungan atas persetujuan pemilik akun keluarga tersebut, terbatas dan tercatat. Tidak satu pun fasilitas ini membuka akses ke isi data acara, tamu, nominal, foto, atau rangkuman keluarga mana pun di luar pengecualian dukungan yang disetujui tersebut. (18) **Aplikasi tersedia sebagai PWA nyata** (manifest + service worker, dapat dipasang ke layar utama). (19) **Satu gerbang login di depan; kunci pemilik dikirim lewat body POST `/pemilik`, bukan query URL** — perbaikan bug "kunci tidak cocok" palsu (fetch `redirect: manual` mengembalikan `opaqueredirect` berstatus 0, bukan 302). (20) **Penguatan keamanan**: kata sandi PBKDF2-SHA-256 (600.000 iterasi, hash lama ditingkatkan saat login), token sesi dan undangan acara ter-hash, kunci OCR dan kunci undangan terenkripsi AES-GCM, rate limit per aksi, gate `/files/`, magic-byte upload, CSP / nosniff / X-Frame, CSV neutralisation, `tautanPeta` http(s) saja, undangan acara kedaluwarsa 30 hari, dan "Keluar dari semua perangkat lain". (21) **Pindai Foto / Tambah Manual dibuka sebagai popup**, dan bila belum ada acara tampil popup "Belum ada acara" — tombol masuk tidak pernah dinonaktifkan tanpa penjelasan. (22) **Undangan digital Versi 2.0 sudah dibangun dan live**: tautan langsung `/u/<KODE>` tanpa kode untuk diketik, kode mengikuti judul acara dengan awalan yang dibekukan, Tempel daftar tamu, jawaban RSVP tersimpan di perangkat tamu dengan guard anti-timpa dan batas 20 tamu baru dari tautan umum. (23) **Endpoint dashboard `GET /api/ringkasan-dashboard`** menyediakan agregat saja dengan header `x-kunci-pemilik`. (24) **Hapus keluarga** oleh pemilik dengan pengaman (Keluarga Utama id 1 tidak dapat dihapus, keluarga berpaket aktif ditolak, wajib ketik nama persis + alasan, batch atomik + audit log). (25) **Navigasi ponsel "4 + Lainnya"** dengan Tema di dalam lembar Lainnya dan tanpa tombol mengambang. (26) **Toggle Nonaktifkan / Aktifkan per penyedia OCR** dan resolusi nama model Gemini per scan lewat ListModels (model lama `gemini-2.0-flash` pensiun 1 Juni 2026; model yang terbukti live: `gemini-3.5-flash-lite`) beserta log nama model per percobaan. (27) **Aturan kuota scan gratis bersifat seumur hidup** (1.000 per keluarga): gate menolak sebelum panggilan OCR, baca ulang draf tidak menambah hitungan kuota tetapi tetap memakai layanan OCR, membuang draf mengembalikan kuota, tombol "Lihat Paket" pada pesan kuota habis, dan teks pemakaian memakai "(total)". (28) **Perbaikan alur**: tiket bantuan dapat dibuat / dibalas keluarga, guard fuzzy RSVP memeriksa nama persis dulu, persetujuan pembelian menolak harga null, pesan sesi kedaluwarsa + redirect ke Masuk, pencarian nominal (kueri angka), tanggal ekspor Asia/Jakarta, nominal kosong pada Tambah Manual default Rp 50.000, dan teks bantuan pencarian menyebut nominal. (29) **OCR mandiri tanpa API (TrOCR + OpenCV) diuji 9 Desember 2026 dan dinyatakan TIDAK LAYAK** (akurasi 0/26 baris; butuh fine-tuning data tulisan tangan Indonesia) — tetap Datalab utama + Gemini cadangan; artefak prototipe sudah dibuang. (30) **Celah yang masih terbuka dicatat jujur pada Bagian 19** dan tidak disembunyikan: model kunci per keluarga untuk pengguna gratis belum diimplementasikan, tidak ada batas agregat kuota Datalab pemilik, cookie pemilik stateless, tidak ada meter kuota Datalab di dashboard pemilik, batas pemakaian key server per keluarga belum tersedia sebagai pengaturan, menu Tamu / status kehadiran belum diputuskan, dan harga paket + rekening saat ini masih dummy.

## 18. Kesimpulan kebutuhan

Inti produk CATETAMU ini bukan pada scan itu sendiri, melainkan pada kepercayaan terhadap data sesudahnya. Foto buku tamu yang menjadi tabel yang dapat dikoreksi, dikonfirmasi, dicari, dicocokkan secara pintar, dan ditotalkan antar acara akan mengubah catatan yang selama ini mengandalkan ingatan menjadi rujukan yang pasti setiap kali pengguna menerima undangan berikutnya. Opsi tambah data manual memastikan rujukan itu lengkap: pemberian yang dikirim lewat transfer bank — yang tidak pernah tertulis di buku tamu — cukup diketik manual dengan Nama, Alamat, dan Nominal, tanpa penanda sumber dan tanpa bukti transfer, lalu ikut terhitung dalam total yang sama. Pengerjaannya dapat dibantu akun keluarga lain, dengan pemilik akun memegang kendali penuh dan setiap anggota keluarga hanya mengubah data yang dia input sendiri. Seluruhnya berjalan sebagai satu layanan yang disediakan pemilik server kepada banyak keluarga pengguna, dengan setiap keluarga sebagai tenant yang terisolasi penuh — tidak terlihat, tidak tercari, tidak tercocokkan, dan tidak tertotalkan dengan keluarga lain — sehingga kepercayaan itu juga berlaku antar keluarga yang sama-sama memakai layanan. Layanannya sendiri diatur secara dinamis oleh pemilik aplikasi: batas gratis, harga, masa berlaku (sekali pakai per acara, bulanan, dan 1 tahun), dan fitur premium diubah dari panel pengaturan tanpa mengubah kode, pembayaran paket berjalan via transfer bank dengan verifikasi manual oleh pemilik, dan berakhirnya masa berlaku paket — termasuk langganan 1 tahun — tidak pernah menghapus data pengguna: data tetap tersimpan, tetap dapat dilihat, dicari, dan diekspor, dan hidup kembali penuh saat pengguna berlangganan lagi. Untuk menjalankan layanan itu sehari-hari, pemilik aplikasi dibekali tujuh fasilitas pemilik (Bagian 5.16) — dashboard, pengelolaan pengguna dan key server, tindakan paket manual, pengumuman, laporan bisnis, dan dukungan — yang seluruhnya bekerja hanya di atas metadata layanan, dengan satu-satunya jalan melihat data keluarga adalah dukungan yang disetujui pemilik akunnya sendiri. Pengembangan undangan digital (Versi 2.0) sudah selesai dan live: tamu diundang lewat template dan tautan langsung yang dibagikan melalui WhatsApp, memberi RSVP, masuk daftar tamu undangan, dan setelah acara pemberian mereka tercatat lewat buku tamu dan terhubung kembali ke daftar tersebut — tanpa mengubah inti MVP yang sudah berjalan.

## 19. Diketahui belum — celah terbuka (per v1.10, Desember 2026)

Bagian ini mencatat jujur apa yang belum beres, agar PRD tidak mengklaim lebih dari keadaan aplikasi. Tidak satu pun butir di bawah ini mengubah keputusan produk pada Bagian 17; masing-masing menunggu keputusan atau pekerjaan lanjutan.

- **Model kunci OCR per keluarga untuk pengguna gratis belum diimplementasikan.** Desain bertingkat pada Bagian 5.8 tetap berlaku sebagai target, tetapi formulir kunci di Pengaturan keluarga saat ini disembunyikan karena penyimpanan kunci per keluarga selalu ditolak (403). Sampai diimplementasikan, scan pengguna gratis memakai kunci server yang dikelola pemilik — sama seperti pengguna berbayar.
- **Tidak ada batas agregat kuota Datalab pemilik.** Batas 1.000 scan gratis berlaku per keluarga tanpa pengaman total: 40 keluarga × 1.000 sudah menghabiskan jatah ~40.000 halaman Datalab, dan setelah itu semua keluarga gagal scan meski kuota gratisnya tersisa. Ini risiko bisnis, bukan kesalahan alur kuota per keluarga.
- **Cookie pemilik stateless.** Cookie pemilik tidak dapat dicabut per perangkat; jalan daruratnya adalah rotasi kunci pemilik — dengan konsekuensi enkripsi pada Bagian 5.16.3. "Keluar dari semua perangkat lain" hanya mencabut sesi keluarga, bukan cookie pemilik.
- **Tidak ada meter kuota Datalab di dashboard pemilik.** Pemakaian penyedia tidak terlacak, sehingga dashboard hanya menampilkan total scan — bukan sisa kuota Datalab. Menampilkan "X dari 40.000" tanpa data pemakaian nyata akan mengarang angka.
- **Batas pemakaian key server per keluarga (Bagian 5.16.3) belum tersedia sebagai pengaturan pemilik yang berfungsi.** Yang berlaku saat ini adalah batas halaman scan gratis per keluarga (Bagian 5.12) dan toggle Nonaktifkan / Aktifkan per penyedia.
- **Gate kuota memiliki race condition kecil.** Pemeriksaan `terpakai` dan penyisipan hasil scan tidak berada dalam satu transaksi: dua scan bersamaan tepat di `batas-1` dapat sama-sama lolos dan menghasilkan `batas+1`. Dampak: 1 halaman. Ditemukan lewat peninjauan kode, belum diuji.
- **Menu Tamu / status kehadiran belum diputuskan.** Mockup dashboard menampilkan menu Tamu dengan status kehadiran; keputusan apakah menu ini dibangun masih terbuka.
- **Harga paket dan rekening saat ini masih dummy dan wajib diganti pemilik sebelum penjualan nyata.** Nilai live per 9 Desember 2026: Bulanan Rp 50.000, Tahunan Rp 500.000, Sekali Pakai Rp 25.000, rekening BCA 1234567890 a.n. CATETAMU (Dummy). Permohonan yang diajukan saat harga masih kosong tidak dapat disetujui kemudian — keluarga tersebut harus mengajukan ulang setelah harga diatur.
- **OCR mandiri tanpa API (TrOCR) sudah diuji dan TIDAK LAYAK** (Bagian 9.3): akurasi 0/26 baris pada foto buku tamu asli; satu-satunya jalan adalah fine-tuning dengan ratusan–ribuan baris tulisan tangan Indonesia berlabel. Artefak prototipe sudah dibuang; tidak ada pekerjaan lanjutan sampai ada data latih.
- **Laporan pemilik (Bagian 5.16.6) dan dashboard pemilik (Bagian 5.16.1) belum memiliki grafik / tren.** Statistik tren nominal dan lonceng notifikasi dari mockup juga belum dibangun.
- **Draf scan duplikat lama yang belum dikonfirmasi** (dua draf 26 baris yang sama dari pengujian awal) masih tersimpan pada Keluarga Utama; dibuang dari UI bila sudah tidak diperlukan, bukan dengan edit basis data manual.
