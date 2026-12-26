# Changelog

## 2026-12-27 — Lima Perbaikan Keamanan (Review Goldfish)
- **Asal tautan reset dari server**: Tautan reset kata sandi kini dibangun dari `CATETAMU_URL_PUBLIK` di konfigurasi server, tidak pernah dari alamat kiriman peramban — email resmi tidak lagi bisa diarahkan ke domain penyerang. Belum diatur = email reset tidak dikirim (balasan tetap generik).
- **Kunci pemilik ditegakkan**: Placeholder contoh (termasuk dari `.env.example`) dan kunci kurang dari 32 karakter ditolak; server menolak berjalan di lingkungan apa pun tanpa kunci yang sah, kecuali mode lokal eksplisit `CATETAMU_MODE_LOKAL=1` di mesin sendiri. Menjalankan manual tanpa kunci tidak lagi membuka semua aksi.
- **Kuota OCR append-only (migrasi `0012_ledger_pemakaian_ocr`)**: Setiap panggilan OCR berbayar dicatat di ledger `pemakaian_ocr` sebagai reservasi atomik sebelum OCR dipanggil; membuang draf/menghapus acara tidak mengembalikan kuota, dan scan paralel tidak sama-sama lolos batas. Scan lama terhitung lewat backfill migrasi. OCR yang gagal total ditandai `gagal` dan tidak terhitung kuota.
- **Baca ulang dari foto tersimpan**: `reextractDraft` membaca foto milik draf dari penyimpanan server (bukan kiriman klien) dan terhitung kuota yang sama seperti scan baru.
- **Token undangan digital diperpanjang**: Bagian acak token baru 12 karakter (sebelumnya akhiran 4 karakter sesudah slug judul). Token lama yang sudah beredar tetap berlaku dan ditampilkan apa adanya; membuat ulang tautan menaikkannya ke format baru.
- **Keluarga dinonaktifkan = sesi dicabut**: `setFamilyStatus` mencabut seluruh sesi login keluarga saat itu juga, dan sesi keluarga nonaktif tidak lagi dikenali.
- **Tes**: `standalone/keamanan.test.ts` (bun:test, SQLite in-memory) untuk kelima perbaikan di atas.
- **Koreksi changelog**: Entri 2026-12-09 "Migrasi Atomik", "GitHub Actions CI", dan sebagian "Audit Keamanan…" di bawah ternyata tidak ada di kode yang terbit (tidak ada modularisasi `server/src/inti.ts` dkk., tidak ada workflow CI, migrasi dijalankan per pernyataan, redaksi aksi publik dan atomisitas `confirmScan`/`approvePurchaseRequest` belum ada) — entri-entri itu ditandai terkoreksi, bukan dihapus diam-diam. Pencabutan sesi keluarga nonaktif dari entri itu baru benar-benar ada mulai perbaikan ini.

## 2026-12-23 — Lupa Kata Sandi lewat Email
- **Reset kata sandi ([Akun.tsx](client/src/Akun.tsx), [Beranda.tsx](client/src/Beranda.tsx), [App.tsx](client/src/App.tsx), [actions.ts](server/src/actions.ts))**: Tautan **Lupa kata sandi?** di form Masuk mengirim email berisi tautan reset sekali pakai berlaku 60 menit (`#reset-sandi=TOKEN`); hanya hash token yang disimpan (migrasi `0011_token_reset_sandi`), maksimal 3 permintaan per akun per jam, balasan selalu generik anti-enumerasi, dan setelah reset semua sesi login dicabut.
- **SMTP pemilik ([Pengaturan.tsx](client/src/Pengaturan.tsx))**: Kartu **Email (SMTP) untuk Reset Kata Sandi** di Panel Pemilik → Pengaturan — host, port, pengguna, kata sandi (terenkripsi, tidak pernah ditampilkan kembali), pengirim, keamanan STARTTLS/SSL/tanpa, plus Kirim Email Tes. Pengiriman memakai nodemailer; tanpa SMTP terkonfigurasi tidak ada email terkirim.

## 2026-12-23 — Tombol Cek Update Model Gemini
- **Cek Update Model ([Pengaturan.tsx](client/src/Pengaturan.tsx), [actions.ts](server/src/actions.ts))**: Kartu Gemini AI Studio di Panel Pemilik kini punya tombol ikon **Cek Update Model** yang membaca daftar model resmi Google (ListModels), menampilkan model dipakai vs terbaru kelas cepat (Helium/Hydrogen dikenali), daftar model tersedia, dan peringatan bila model pilihan sudah obsolete. Pemilik yang menentukan: tekan **Pakai …** untuk memilih, atau **Kembali Otomatis**; tidak ada pergantian otomatis.
- **Runtime OCR ([runtime.ts](standalone/runtime.ts), [server.ts](standalone/server.ts))**: Model pilihan pemilik dicoba lebih dulu saat scan; bila sudah obsolete (404) runtime lanjut ke kandidat berikutnya. Tanpa pilihan, perilaku otomatis lama tetap (flash-lite termurah lebih dulu).

## 2026-12-09 — Status Kosong di Halaman Keluarga Kini Punya Rumah
- **Status kosong keluarga**: Pesan kosong di halaman keluarga yang tadinya teks lepas kini tinggal dalam kartu berbingkai seperti bagian lainnya — "Belum ada pencarian." dan "Tidak ditemukan tamu yang cocok" di Cari Tamu, "Belum ada data." di Rangkuman Per Orang, "Belum ada acara." di Beranda/Acara, "Belum ada catatan tamu" di detail acara, "Belum ada keanggotaan" dan "Belum ada anggota" di Akun, "Belum ada data tamu lama" dan "Belum ada tamu undangan" di Undangan Digital, serta "Belum ada baris pada draf ini" di pratinjau scan. Paragraf penjelasan di bawah judul dan teks yang sudah berada dalam kartu tidak diubah.

## 2026-12-09 — Tombol Tema di Sheet "Lainnya" Kini Selebar Baris
- **Tombol Tema ([components.tsx](client/src/components.tsx))**: Tombol "Tampilan gelap/terang" di sheet Menu Lainnya tadinya hanya selebar ikon + teks (173px dari baris 358px di HP 390px), sehingga ketukan di sisi kanan baris tidak merespons — harus menekan dekat teks. Kini tombol `w-full min-h-11` sehingga seluruh baris bisa diketuk; perbaikan yang sama berlaku di sidebar desktop.

## 2026-12-09 — Rapikan Halaman Panel Pemilik yang "Tidak Punya Rumah"
- **Laporan Pemilik ([Pemilik.tsx](client/src/Pemilik.tsx))**: Bagian bawah laporan yang tadinya daftar teks polos kini tinggal dalam kartu berbingkai seperti bagian atasnya — "Pemasukan per Bulan" (baris grafik), "Pemasukan per Paket", "Paket Paling Laku", dan "Keluarga Aktif & Baru per Bulan" masing-masing dalam kartu dengan baris dipisah garis.
- **Status Kosong ([Pemilik.tsx](client/src/Pemilik.tsx), [Bantuan.tsx](client/src/Bantuan.tsx))**: Pesan kosong di Permohonan Langganan, Batalkan Paket, Pengumuman, dan Bantuan/Dukungan kini dalam kartu berbingkai, bukan lagi teks polos yang mengambang.
- **Keterangan Paket ([Pengaturan.tsx](client/src/Pengaturan.tsx))**: Kolom Keterangan di Paket & Harga diubah dari input satu baris (teks panjang terpotong) menjadi textarea 2 baris.

## 2026-12-09 — Rapikan Log Tindakan Pemilik & Kolom Alasan
- **Catatan Tindakan Pemilik ([Pemilik.tsx](client/src/Pemilik.tsx))**: Log yang tadinya baris teks polos tanpa wadah kini tinggal dalam kartu berbingkai seperti kartu keluarga — tiap entri jadi baris rapi dengan tanggal sendiri, nama tindakan tebal, dan rincian di bawahnya. Kode tindakan (`hapus_keluarga`, dsb.) ditampilkan sebagai label yang bisa dibaca.
- **Kolom Alasan ([Pemilik.tsx](client/src/Pemilik.tsx))**: Kolom Alasan kini selebar kartu di baris sendiri, tombol-tombol tindakan di baris bawahnya — sebelumnya kolomnya kejepit satu kata per baris di lebar ~1000px karena berbagi baris dengan tombol.

## 2026-12-09 — Migrasi Atomik & Pembersihan Impor Server *(terkoreksi 2026-12-27: tidak ada di kode yang terbit)*
- **Migrasi SQLite Atomik ([standalone/migrate.ts](standalone/migrate.ts))**: Setiap berkas migrasi kini dijalankan beserta pencatatan `__catetamu_migrasi` dalam satu `client.batch(..., "write")` agar tidak meninggalkan tabel setengah termigrasi bila proses berhenti di tengah jalan.
- **Pembersihan Impor ([server/src/inti.ts](server/src/inti.ts))**: Menghapus 6 impor yang tidak terpakai setelah pemecahan `actions.ts`.

## 2026-12-09 — GitHub Actions CI *(terkoreksi 2026-12-27: workflow tidak ada di repo)*
- **Workflow CI ([.github/workflows/ci.yml](.github/workflows/ci.yml))**: Menambahkan pipeline otomatis pada push/PR ke `main` untuk menjalankan `bun install --frozen-lockfile`, `bun run setup`, `bun test`, dan `bun run build` di folder `standalone/`.

## 2026-12-09 — Polesan UI (`unslop`) & Modern Web Guidance
- **Tipografi & Angka ([Beranda.tsx](client/src/Beranda.tsx), [App.tsx](client/src/App.tsx), [Acara.tsx](client/src/Acara.tsx), [Pemilik.tsx](client/src/Pemilik.tsx), [components.tsx](client/src/components.tsx))**: Bobot judul diturunkan dari `font-extrabold` ke `font-bold`, label metrik diubah ke *sentence case*, teks `11px` dinaikkan ke `text-xs`, dan angka nominal Rupiah memakai `tabular-nums`.
- **Modal Native `<dialog>` ([Acara.tsx](client/src/Acara.tsx), [App.tsx](client/src/App.tsx), [theme.css](client/src/theme.css))**: `PopupPanel` dan dialog `"Belum ada acara"` kini memakai `<dialog>` native (`showModal()`, `onCancel`, light-dismiss luar batas dialog) serta `overscroll-behavior: contain` pada `dialog:modal` dan `dialog::backdrop`.
- **Aksesibilitas & Autofill ([Beranda.tsx](client/src/Beranda.tsx), [Acara.tsx](client/src/Acara.tsx), [App.tsx](client/src/App.tsx))**: Menambahkan atribut `id`, `name`, dan `autoComplete` pada formulir masuk/daftar, tambah manual, dan pencarian dashboard.

## 2026-12-09 — Perbaikan UX & Tampilan Klien (Desktop & Ponsel)
- **Halaman Depan ([Beranda.tsx](client/src/Beranda.tsx))**: Latar header lengket dibuat solid, jarak atas hero diperbesar, `scroll-margin-top` disesuaikan untuk header ponsel 2 baris, tombol `Masuk` ditampilkan di ponsel, dan klik `Beranda` menggulir ke atas penuh (`top: 0`).
- **Navigasi & Fokus ([App.tsx](client/src/App.tsx), [theme.css](client/src/theme.css))**: Posisi scroll di-reset saat berpindah antara halaman depan dan formulir masuk/daftar; outline fokus non-keyboard disembunyikan (`:focus:not(:focus-visible)`).
- **Detail Acara & Modal ([Acara.tsx](client/src/Acara.tsx), [ScanFlow.tsx](client/src/ScanFlow.tsx))**: `Daftar Tamu` dipindah ke atas `Undang Anggota` / `Undangan Digital`, `Ubah Acara` dibuka sebagai modal, tombol tutup ganda pada modal `Pindai Foto` & `Tambah Data Manual` dihapus, tombol aksi utama ponsel tetap 1 baris, dan query acara yang dihapus dibersihkan agar tidak memicu refetch `400`.
- **Dashboard, Copy & Placeholder ([App.tsx](client/src/App.tsx), [Akun.tsx](client/src/Akun.tsx), [Pengaturan.tsx](client/src/Pengaturan.tsx), [Undangan.tsx](client/src/Undangan.tsx))**: Duplikat tombol aksi di kartu `Daftar Tamu` dihapus, tombol `+ Acara Baru` ditambahkan pada kondisi 0 acara, placeholder pencarian/kode undangan/nominal dirapikan agar tidak terpotong di 390px, dan istilah teknis internal (`template pemilik server`, `API key OCR`) dibersihkan.

## 2026-12-09 — Audit Keamanan, Atomisitas, Performa, dan Modularisasi Server *(terkoreksi 2026-12-27: sebagian besar belum ada di kode; lihat catatan koreksi di entri 2026-12-27)*

### Perbaikan Keamanan & Integritas Data
- **Redaksi aksi publik (`getSettings`, `getAnnouncements`)**: Pemanggil anonim pada mode server publik tidak lagi menerima data `keluarga` bawaan (`scanTerpakai`, `langganan`, samaran kunci OCR, maupun pengumuman khusus keluarga/paket tertentu).
- **Pencabutan sesi keluarga nonaktif (`setFamilyStatus`)**: Menonaktifkan keluarga kini langsung menghapus seluruh baris `sesi_pengguna` milik akun-akun keluarga tersebut.
- **Konfirmasi & pemindaian atomik (`confirmScan`, `scanPhoto`)**:
  - `confirmScan` mengklaim status `"draf"` secara atomik sebelum menyisipkan data tamu secara batch (mencegah duplikasi akibat ketukan ganda) dan memulihkan status bila gagal.
  - `scanPhoto` mencatat baris `hasil_scan` sebelum memanggil OCR dan menghapusnya bila OCR gagal agar permintaan bersamaan tidak melewati batas kuota gratis.
- **Persetujuan paket atomik (`approvePurchaseRequest`)**: Mengklaim status `"menunggu"` secara atomik sebelum mengaktifkan paket dan memulihkan status bila gagal.
- **Pembersihan relasi undangan (`deleteEvent`, `deleteEntry`)**: `deleteEvent` kini ikut menghapus `tamu_undangan`, `undangan_digital`, dan foto sampulnya; `deleteEntry` mengosongkan `catatan_id` / `orang_id` pada `tamu_undangan` sebelum menghapus catatan/orang.

### Performa & Keandalan
- **Pencocokan kandidat scan (`denganKandidat`, `simpanBarisDraf`)**: `bangunRingkasanOrang` dipanggil sekali per pemindaian (bukan per baris), dan baris draf disimpan dalam satu batch `INSERT`.
- **Ringkasan dashboard pemilik (`tanganiRingkasanDashboard`)**: Pengelompokan catatan tamu, tamu undangan, dan undangan aktif memakai `Map`/`Set` sekali jalan.
- **Batas waktu OCR Datalab (`ocrDatalab`)**: Unggah awal dan polling kini berbagi satu anggaran waktu `timeoutMs` agar tidak melewati batas waktu proxy.
- **Penanganan URL (`standalone/server.ts`)**: Karakter `%` tidak valid pada jalur `/files/` dan berkas statis kini mengembalikan `400` alih-alih `500`.

### Struktur & Pengujian
- **Modularisasi `server/src/actions.ts`**: Dipecah per domain ke [inti.ts](server/src/inti.ts), [aksi-tamu.ts](server/src/aksi-tamu.ts), [aksi-paket.ts](server/src/aksi-paket.ts), [aksi-akun.ts](server/src/aksi-akun.ts), [aksi-pemilik.ts](server/src/aksi-pemilik.ts), dan [aksi-undangan.ts](server/src/aksi-undangan.ts) tanpa mengubah antarmuka `Actions`.
- **Tes integrasi (`standalone/actions.test.ts`)**: Menambahkan 5 tes `bun:test` dengan SQLite in-memory untuk jalur keamanan, atomisitas, dan pembersihan data.
