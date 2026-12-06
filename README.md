# CATETAMU

Aplikasi web pencatat buku tamu acara (hajatan, khitanan, pernikahan, ulang tahun, dan acara keluarga lainnya) berbahasa Indonesia. CATETAMU memindai foto halaman buku tamu tulisan tangan menjadi data terstruktur, menyediakan entri manual, pencarian tamu, pencocokan nama pintar, dan rangkuman nominal antar acara — sehingga penyelenggara acara tidak perlu lagi menebak berapa nominal yang pernah diberikan seseorang pada acara sebelumnya.

Dokumen kebutuhan produk lengkap ada di [`docs/PRD.md`](docs/PRD.md) (PRD v1.9), dan acuan tampilan ada di [`docs/desain/`](docs/desain/).

## Cara memakai

CATETAMU dipakai lewat browser — di HP maupun di komputer. Tidak perlu memasang apa-apa lagi, cukup buka aplikasinya.

1. **Daftar / masuk**: di halaman depan, tekan **Daftar** untuk membuat akun (satu akun = satu keluarga), atau **Masuk** kalau sudah punya akun. Di perangkat yang sudah pernah dipakai, tersedia tombol **Masuk sebagai Pemilik Perangkat**.
2. **Buat acara**: menu Acara → buat acara baru (nama, jenis: hajatan/khitanan/pernikahan/ulang tahun/lainnya, tanggal, lokasi).
3. **Pindai foto buku tamu**: dari detail acara, tekan **Pindai Foto**, lalu pilih foto halaman buku tamu. Hasil bacaan masuk sebagai **draf** — periksa dan koreksi Nama, Alamat, dan Nominal di pratinjau, lalu tekan **Konfirmasi & Simpan**. Draf yang belum dikonfirmasi bisa dibuka lagi lewat "Draf Scan Belum Dikonfirmasi".
4. **Tambah manual**: menu Tambah Manual — hanya tiga kolom: Nama, Alamat, Nominal. Cocok untuk amplop atau transfer yang tidak lewat buku tamu.
5. **Cari & rangkuman**: menu Cari untuk mencari tamu berdasarkan nama/alamat; menu Rangkuman menampilkan total nominal per orang lintas acara (mis. memberi 100 ribu di khitanan dan 100 ribu di pernikahan → total 200 ribu).
6. **Undangan digital**: dari detail acara, buat undangan digital dari template, bagikan kode undangan lewat WhatsApp, dan tamu mengisi RSVP tanpa login lewat tautan yang sama. Setelah acara, tautkan tamu undangan ke catatan buku tamu lewat saran pencocokan nama.
7. **Ekspor data**: unduh data keluarga ke Excel, PDF, atau CSV dari menu ekspor.

## Fitur

### Tahap 1 — Inti buku tamu
- **Acara**: buat dan kelola banyak acara (jenis, tanggal, lokasi, catatan).
- **Pindai foto buku tamu**: foto halaman buku tamu dibaca menjadi baris **Nama, Alamat, Nominal**. Hasil bacaan masuk sebagai **draf** yang ditampilkan di tabel pratinjau untuk diperiksa, dikoreksi, ditambah, atau dihapus barisnya sebelum dikonfirmasi menjadi data tersimpan. Baris yang dibaca dengan keyakinan rendah ditandai agar diperiksa.
- **Draf tersimpan**: draf scan dapat ditutup dan dibuka lagi kapan pun lewat daftar "Draf Scan Belum Dikonfirmasi" di dashboard dan detail acara; draf lama dapat diisi kembali dengan membaca ulang foto tersimpan tanpa memakai kuota scan.
- **Entri manual**: tambah tamu satu per satu, dan nominal yang sudah tersimpan dapat diubah.
- **Pencocokan nama pintar**: nama + alamat dicocokkan antar catatan; pengguna diberi tahu bila ada orang yang kemungkinan sama agar riwayatnya menyatu.
- **Cari tamu** berdasarkan nama atau alamat, dan **rangkuman per orang** yang menjumlahkan nominal seseorang lintas acara, plus rangkuman per acara.
- **Kuota scan**: 1.000 halaman pertama gratis (dapat diatur pemilik), selebihnya memerlukan paket berbayar.
- **Kunci OCR per penyedia** diatur dari halaman Pengaturan (Datalab/Chandra, Gemini, Google Vision); pengguna gratis mengatur kuncinya sendiri, pengguna berbayar diaturkan pemilik server.
- **Deteksi data ganda**:
  - Foto yang sama persis tidak dibaca ulang dan tidak memakai kuota; pengguna diberi pilihan tetap memindai atau membatalkan.
  - Baris yang sama (Nama + Alamat + Nominal) diperiksa sebelum konfirmasi, dengan pilihan melewati baris yang sudah ada, menyimpan semua, atau membatalkan.
  - Isi yang sama walau fotonya berbeda: bila isi draf mirip dengan data tersimpan lebih dari 10 baris (kasus banyak pengisi memotret halaman yang sama dari HP berbeda), muncul peringatan "sudah pernah di-upload" dengan opsi **Buang draf ini** atau **Lanjut periksa**.

### Tahap 2 — Paket berbayar & verifikasi pembayaran
- **Paket dinamis** yang diatur pemilik aplikasi: sekali pakai (terikat satu acara), bulanan, dan tahunan; harga dan masa berlaku dapat diubah sewaktu-waktu.
- **Pembelian via transfer bank** dengan verifikasi manual oleh pemilik: pengguna mengajukan pembelian (nama pembeli, acara untuk paket sekali pakai, bukti transfer opsional), pemilik menyetujui (masa berlaku dapat disesuaikan) atau menolak dengan alasan. Permintaan yang masih menunggu dapat dibatalkan pengaju.
- **Langganan aktif**: perpanjangan menumpuk dari akhir masa aktif yang berjalan. Paket aktif membuka scan melampaui batas gratis.
- **Data tidak pernah dihapus** saat paket berakhir — hanya scan baru yang kembali ke batas gratis; tambah manual, cari, rangkuman, dan ekspor tidak pernah digerbangi paket.

### Tahap 3 — Akun, undangan anggota, ekspor, fasilitas pemilik
- **Akun & keluarga**: setiap akun memiliki keluarga (ruang data) sendiri; data antar keluarga terisolasi penuh — tidak tercampur dalam daftar, pencarian, maupun rangkuman.
- **Undangan anggota per acara**: pemilik acara membagikan kode undangan khusus satu acara; calon anggota login/mendaftar, menerima notifikasi undangan, lalu menekan **Gabung** atau **Tolak**. Anggota hanya dapat mengubah/menghapus data yang dia input sendiri, dan acara milik anggota tetap terpisah dari acara yang dibantu. Kode dapat dinonaktifkan atau dibuat ulang.
- **Ekspor data keluarga** ke Excel (.xlsx — satu sheet per acara + rangkuman per orang), PDF, dan CSV. Anggota hanya dapat mengekspor bila pemilik acara mengizinkan.
- **Fasilitas pemilik aplikasi**: dashboard pemilik; manajemen pengguna/keluarga (nonaktifkan beralasan, atur ulang akses — data tidak dihapus); manajemen kunci API server; pemberian/perpanjangan paket manual ke keluarga mana pun dan pembatalan paket dengan catatan pengembalian dana; pengumuman bertarget (semua keluarga, paket tertentu, atau satu keluarga); laporan pemilik (pemasukan terverifikasi, refund, paket terlaris); dan tiket bantuan di mana pemilik hanya dapat melihat data keluarga pelapor **dengan persetujuan pemilik akun**, untuk jangka waktu terbatas, dan setiap akses tercatat.

### Versi 2.0 — Undangan digital
- **Undangan digital per acara** dari template yang disediakan dan dikelola pemilik server (nama, gaya tampilan, tingkat gratis/premium, deskripsi).
- **Kode undangan umum dan personal per tamu**, dibagikan lewat WhatsApp dan sejenisnya. Token tautan tersimpan hanya sebagai hash; tautan dapat dibuat ulang/dinonaktifkan.
- **RSVP tanpa login**: tamu membuka undangan dan mengisi RSVP (hadir / tidak hadir / belum pasti, jumlah orang, pesan) tanpa login dan tanpa akun CATETAMU, dan dapat memperbarui jawabannya lewat tautan yang sama. Halaman publik tidak pernah menampilkan nominal atau data keluarga lain.
- **Daftar tamu undangan**: diisi manual atau diambil dari data tamu lama lengkap dengan riwayat pemberiannya.
- **Terhubung dengan buku tamu setelah acara**: tamu undangan ditautkan ke catatan buku tamu pada acara dan keluarga yang sama lewat saran pencocokan nama pintar yang dikonfirmasi pengguna; status RSVP tampil di samping catatan tertaut.
- **Gratis vs premium**: tingkat gratis dibatasi template gratis dan jumlah tamu per acara (bawaan 100, dapat diatur pemilik); paket berbayar aktif membuka template premium, foto sampul, dan tamu tanpa batas.

### Tampilan
Antarmuka mobile-first mengikuti acuan di `docs/desain/`: menu ponsel berupa bilah bawah tetap, tombol besar yang mudah disentuh, dan dapat ditambahkan ke layar utama perangkat.

## Cara memasang sendiri

Buat yang mau memasang CATETAMU dari kode sumbernya, caranya seperti memasang aplikasi web pada umumnya.

### Yang dibutuhkan

- **Git** — untuk mengunduh kode.
- **Bun 1.3.10** — runtime dan package manager yang dipakai proyek ini (lihat `"packageManager"` di `package.json`).
- **Browser modern** — di HP maupun di komputer. Di HP, aplikasi bisa ditambahkan ke layar utama supaya terasa seperti aplikasi biasa.

### 1. Unduh kode

```bash
git clone https://github.com/rtofreak/CATETAMU.git
cd CATETAMU
```

### 2. Pasang dependensi

```bash
bun install
```

Perintah ini memasang semua paket yang tercatat di `bun.lock`.

### 3. Build aplikasi

```bash
bun run build
```

Build menghasilkan hasil jadi aplikasi: tampilan di `client/dist/` dan logika server di `server/dist/`. Perintah lain yang tersedia (semuanya ada di `package.json`):

```bash
bun run typecheck    # pemeriksaan tipe klien & server
bun run build:server # hanya build server
bun run build:client # hanya build klien
```

Hasil build (`client/dist/`, `server/dist/`) sengaja tidak masuk repositori (lihat `.gitignore`).

### 4. Jalankan

Setelah build selesai, jalankan aplikasi dari hasil build tersebut, lalu buka di browser. Halaman depan akan menampilkan tombol **Masuk** dan **Daftar** — dari sana ikuti langkah di [Cara memakai](#cara-memakai).

### Pengaturan kunci OCR

Kunci API untuk pembaca foto (Datalab/Chandra sebagai jalur utama, Gemini AI Studio sebagai cadangan, Google Vision sebagai jalur terakhir) **diatur dari dalam aplikasi**, di halaman Pengaturan — bukan dari kode. Pengguna gratis mengatur kuncinya sendiri, pengguna berbayar diaturkan pemilik server. **Jangan pernah menulis kunci API di kode sumber, di file konfigurasi, atau di commit.**

Tidak ada file `.env` yang diperlukan: aplikasi tidak membaca environment variable, dan berkas `.env`, basis data (`app.db`), serta folder unggahan (`blobs/`) sudah masuk `.gitignore`.

### Basis data

- Basis data: **SQLite** melalui Drizzle ORM; skema ada di `server/src/schema.ts`.
- Migrasi SQL ada di `drizzle/` dan diterapkan **berurutan** sesuai `drizzle/meta/_journal.json`:

| Migrasi | Isi |
| --- | --- |
| `0001_initial.sql` | Tabel awal |
| `0002_skema_catetamu_tahap_1.sql` | Skema inti Tahap 1 (acara, orang, catatan tamu, hasil scan) |
| `0003_baris_draf_scan_tersimpan.sql` | Baris draf scan tersimpan |
| `0004_hash_foto_scan_untuk_deteksi_duplikat.sql` | Sidik jari foto untuk deteksi duplikat |
| `0005_paket_berbayar_dan_verifikasi_pembayaran.sql` | Paket berbayar & verifikasi pembayaran |
| `0006_tahap_3_akun_undangan_pengumuman_bantuan.sql` | Akun, undangan anggota, pengumuman, bantuan |
| `0007_undangan_digital_versi_2.sql` | Undangan digital Versi 2.0 |

- **Cadangkan basis data dan folder unggahan secara berkala** — keduanya tidak ada di repositori dan tidak dapat dipulihkan dari Git bila hilang.
- Kata sandi akun tersimpan sebagai hash; token tautan undangan digital tersimpan hanya sebagai hash.

## Teknologi

- **Tampilan**: React 19 + TypeScript, TanStack Query, Tailwind CSS 4 (`client/`).
- **Server**: aksi server bertipe dengan validasi Zod, basis data SQLite melalui Drizzle ORM (`server/`), migrasi SQL di `drizzle/`.
- **Ekspor**: ExcelJS (Excel) dan pdf-lib (PDF) di `server/src/ekspor.ts`.
- **Bahasa & zona**: seluruh antarmuka Bahasa Indonesia; nominal dalam Rupiah.

## Struktur folder

```
client/            Tampilan React (src/ berisi halaman & komponen)
server/            Aksi server, skema basis data, dan ekspor (src/)
drizzle/           Migrasi SQL basis data (berurutan 0001–0007)
docs/PRD.md        Dokumen kebutuhan produk (PRD v1.9)
docs/desain/       Mockup acuan tampilan (dashboard & website)
package.json       Dependensi & skrip build
```

## Tahapan pengembangan

| Tahap | Isi | Status |
| --- | --- | --- |
| Tahap 1 | Acara, scan + pratinjau + koreksi, draf tersimpan, entri manual, pencocokan nama pintar, cari, rangkuman, kuota scan gratis, deteksi data ganda | Selesai |
| Tahap 2 | Paket berbayar dinamis, pembelian via transfer bank, verifikasi manual pemilik, langganan aktif | Selesai |
| Tahap 3 | Akun & keluarga, undangan anggota per acara, ekspor Excel/PDF/CSV, fasilitas pemilik (manajemen keluarga, pengumuman, laporan, bantuan dengan persetujuan) | Selesai |
| Versi 2.0 | Undangan digital: template pemilik server, kode umum & personal, RSVP tanpa login, daftar tamu, penautan ke buku tamu, tingkat gratis/premium | Selesai |

Seluruh tahapan di PRD v1.9 sudah dibangun. Rincian kebutuhan dan aturan bisnis setiap tahap ada di `docs/PRD.md`.

## Catatan

Versi di repositori ini disiapkan untuk dijalankan di platform tempat aplikasi ini dikembangkan; untuk dipasang di server sendiri masih perlu penyesuaian server mandiri (server HTTP, basis data, dan penyimpanan berkas sendiri). Penyesuaian itu sedang disiapkan terpisah dari tutorial di atas.
