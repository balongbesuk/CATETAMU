# CATETAMU

Aplikasi web pencatat buku tamu acara (hajatan, khitanan, pernikahan, ulang tahun, dan acara keluarga lainnya) berbahasa Indonesia. CATETAMU memindai foto halaman buku tamu tulisan tangan menjadi data terstruktur, menyediakan entri manual, pencarian tamu, pencocokan nama pintar, dan rangkuman nominal antar acara — sehingga penyelenggara acara tidak perlu lagi menebak berapa nominal yang pernah diberikan seseorang pada acara sebelumnya.

Dokumen kebutuhan produk lengkap ada di [`docs/PRD.md`](docs/PRD.md) (PRD v1.9), dan acuan tampilan ada di [`docs/desain/`](docs/desain/).

## Fitur

### Tahap 1 — Inti buku tamu
- **Acara**: buat dan kelola banyak acara (jenis, tanggal, lokasi, catatan).
- **Pindai foto buku tamu**: foto halaman buku tamu dibaca menjadi baris **Nama, Alamat, Nominal**. Hasil bacaan masuk sebagai **draf** yang ditampilkan di tabel pratinjau untuk diperiksa, dikoreksi, ditambah, atau dihapus barisnya sebelum dikonfirmasi menjadi data tersimpan. Baris yang dibaca dengan keyakinan rendah ditandai agar diperiksa.
- **Draf tersimpan di server**: draf scan dapat ditutup dan dibuka lagi kapan pun lewat daftar "Draf Scan Belum Dikonfirmasi" di dashboard dan detail acara; draf lama dapat diisi kembali dengan membaca ulang foto tersimpan tanpa memakai kuota scan.
- **Entri manual**: tambah tamu satu per satu (untuk amplop/transfer yang tidak lewat buku tamu), dan nominal yang sudah tersimpan dapat diubah.
- **Pencocokan nama pintar**: nama + alamat dicocokkan antar catatan; pengguna diberi tahu bila ada orang yang kemungkinan sama agar riwayatnya menyatu.
- **Cari tamu** berdasarkan nama atau alamat, dan **rangkuman per orang** yang menjumlahkan nominal seseorang lintas acara (mis. memberi 100 ribu di khitanan dan 100 ribu di pernikahan → total 200 ribu), plus rangkuman per acara.
- **Kuota scan**: 1.000 halaman pertama gratis (dapat diatur pemilik), selebihnya memerlukan paket berbayar.
- **Kunci OCR per penyedia** diatur dari halaman Pengaturan (Datalab/Chandra, Gemini, Google Vision); pengguna gratis mengatur kuncinya sendiri, pengguna berbayar diaturkan pemilik server.
- **Deteksi data ganda**:
  - Foto yang sama persis (sidik jari isi berkas) tidak dibaca ulang dan tidak memakai kuota; pengguna diberi pilihan tetap memindai atau membatalkan.
  - Baris yang sama (Nama + Alamat + Nominal) diperiksa sebelum konfirmasi, dengan pilihan melewati baris yang sudah ada, menyimpan semua, atau membatalkan.
  - Isi yang sama walau fotonya berbeda: bila isi draf mirip dengan data tersimpan lebih dari 10 baris (kasus banyak pengisi memotret halaman yang sama dari HP berbeda), muncul peringatan "sudah pernah di-upload" dengan opsi **Buang draf ini** atau **Lanjut periksa**.

### Tahap 2 — Paket berbayar & verifikasi pembayaran
- **Paket dinamis** yang diatur pemilik aplikasi: sekali pakai (terikat satu acara), bulanan, dan tahunan; harga dan masa berlaku dapat diubah sewaktu-waktu.
- **Pembelian via transfer bank** dengan verifikasi manual oleh pemilik: pengguna mengajukan pembelian (nama pembeli, acara untuk paket sekali pakai, bukti transfer opsional), pemilik menyetujui (masa berlaku dapat disesuaikan) atau menolak dengan alasan. Permintaan yang masih menunggu dapat dibatalkan pengaju.
- **Langganan aktif**: perpanjangan menumpuk dari akhir masa aktif yang berjalan. Paket aktif membuka scan melampaui batas gratis.
- **Data tidak pernah dihapus** saat paket berakhir — hanya scan baru yang kembali ke batas gratis; tambah manual, cari, rangkuman, dan ekspor tidak pernah digerbangi paket.

### Tahap 3 — Akun, undangan anggota, ekspor, fasilitas pemilik
- **Akun & keluarga (multi-tenant)**: setiap akun memiliki keluarga (ruang data) sendiri; data antar keluarga terisolasi penuh — tidak tercampur dalam daftar, pencarian, maupun rangkuman.
- **Undangan anggota per acara**: pemilik acara membagikan kode undangan khusus satu acara; calon anggota login/mendaftar, menerima notifikasi undangan, lalu menekan **Gabung** atau **Tolak**. Anggota hanya dapat mengubah/menghapus data yang dia input sendiri (ditegakkan di server), dan acara milik anggota tetap terpisah dari acara yang dibantu. Tautan/kode dapat dinonaktifkan atau dibuat ulang.
- **Ekspor data keluarga** ke Excel (.xlsx — satu sheet per acara + rangkuman per orang), PDF, dan CSV. Anggota hanya dapat mengekspor bila pemilik acara mengizinkan.
- **Fasilitas pemilik aplikasi (PRD 5.16)**: dashboard pemilik; manajemen pengguna/keluarga (nonaktifkan beralasan, atur ulang akses — data tidak dihapus); manajemen kunci API server; pemberian/perpanjangan paket manual ke keluarga mana pun dan pembatalan paket dengan catatan pengembalian dana; pengumuman bertarget (semua keluarga, paket tertentu, atau satu keluarga); laporan pemilik (pemasukan terverifikasi, refund, paket terlaris); dan tiket bantuan/d dukungan di mana pemilik hanya dapat melihat data keluarga pelapor **dengan persetujuan pemilik akun**, untuk jangka waktu terbatas, dan setiap akses tercatat di log tindakan pemilik.

### Versi 2.0 — Undangan digital
- **Undangan digital per acara** dari template yang disediakan dan dikelola pemilik server (nama, gaya tampilan, tingkat gratis/premium, deskripsi).
- **Kode undangan umum dan personal per tamu**, dibagikan lewat WhatsApp dan sejenisnya. Token tautan tersimpan hanya sebagai hash; tautan dapat dibuat ulang/dinonaktifkan.
- **RSVP tanpa login**: tamu membuka undangan dan mengisi RSVP (hadir / tidak hadir / belum pasti, jumlah orang, pesan) tanpa login dan tanpa akun CATETAMU, dan dapat memperbarui jawabannya lewat tautan yang sama. Halaman publik tidak pernah menampilkan nominal atau data keluarga lain.
- **Daftar tamu undangan**: diisi manual atau diambil dari data tamu lama lengkap dengan riwayat pemberiannya.
- **Terhubung dengan buku tamu setelah acara**: tamu undangan ditautkan ke catatan buku tamu pada acara dan keluarga yang sama lewat saran pencocokan nama pintar yang dikonfirmasi pengguna; status RSVP tampil di samping catatan tertaut.
- **Gratis vs premium**: tingkat gratis dibatasi template gratis dan jumlah tamu per acara (bawaan 100, dapat diatur pemilik); paket berbayar aktif membuka template premium, foto sampul, dan tamu tanpa batas.

### Tampilan
Antarmuka mobile-first mengikuti acuan di `docs/desain/`: menu ponsel berupa bilah bawah tetap, tombol besar yang mudah disentuh, dan meta PWA agar dapat ditambahkan ke layar utama perangkat.

## Teknologi

- **Klien**: React 19 + TypeScript, TanStack Query, Tailwind CSS 4 (`client/`).
- **Server**: aksi server bertipe (typed actions) dengan validasi Zod, basis data SQLite melalui Drizzle ORM (`server/`), migrasi SQL di `drizzle/`.
- **Ekspor**: ExcelJS (Excel) dan pdf-lib (PDF) di `server/src/ekspor.ts`.
- **Runtime**: aplikasi berjalan sebagai *web artifact* di platform Muse (paket `@hatch/space-sdk`); klien memanggil aksi server lewat RPC bertipe, dan pemindaian foto memakai inferensi model melalui runtime.
- **Bahasa & zona**: seluruh antarmuka Bahasa Indonesia; nominal dalam Rupiah.

## Struktur folder

```
client/            Klien React (src/ berisi halaman & komponen)
server/            Aksi server, skema basis data, dan ekspor (src/)
drizzle/           Migrasi SQL basis data (berurutan 0001–0007)
docs/PRD.md        Dokumen kebutuhan produk (PRD v1.9)
docs/desain/       Mockup acuan tampilan (dashboard & website)
package.json       Dependensi & skrip build
space.json         Metadata aplikasi pada platform Muse
```

## Prasyarat

- **Bun 1.3.10** (lihat `"packageManager": "bun@1.3.10"` di `package.json`) — runtime dan package manager yang dipakai proyek ini.
- **Git** — untuk mengkloning repositori.
- **Peramban modern** — aplikasi berbahasa Indonesia dan mobile-first; di ponsel, tambahkan ke layar utama untuk pengalaman seperti aplikasi.

## Instalasi

```bash
git clone https://github.com/rtofreak/CATETAMU.git
cd CATETAMU
bun install          # memasang dependensi (lihat bun.lock)
```

> **Penting:** dependensi `@hatch/space-sdk` di `package.json` adalah dependensi `file:` yang menunjuk ke `file:/opt/hatch/skills/spaces/ts-runtime/dist/space-sdk.tgz` — berkas ini hanya tersedia di dalam lingkungan runtime Muse. Di luar lingkungan itu, `bun install` akan gagal pada dependensi tersebut. Jadi, instalasi dan build dari repositori ini saat ini hanya dapat dilakukan di dalam lingkungan Muse.

## Menjalankan di lokal (development)

Repositori ini **tidak menyediakan skrip development server** — tidak ada perintah `bun run dev` di `package.json`. Aplikasi ini dibangun sebagai *web artifact* di platform Muse, bukan server mandiri. Cara menjalankannya:

1. Pastikan dependensi terpasang (`bun install`).
2. Jalankan pemeriksaan tipe dan build (lihat bagian di bawah) — build menghasilkan `server/dist` dan `client/dist`.
3. Aplikasi dijalankan oleh runtime Muse, dengan entrypoint `client/dist/index.html` (lihat `"entry"` di `space.json`, `platformVersion: 31`).

Perubahan kode klien ada di `client/src/` (halaman: `App.tsx`, `Beranda.tsx` untuk landing & login, `Acara.tsx`, `ScanFlow.tsx`, `Undangan.tsx`, `Pengaturan.tsx`, `Pemilik.tsx`, dan lain-lain); logika server ada di `server/src/actions.ts` beserta skema di `server/src/schema.ts`.

## Build

Skrip yang tersedia di `package.json` (jangan mengarang perintah lain — inilah yang ada):

```bash
bun run typecheck    # pemeriksaan tipe klien & server
bun run build        # build server (server/dist) + klien (client/dist)
bun run build:server # hanya server: bun build ./src/actions.ts --target=bun --outfile=./dist/actions.js
bun run build:client # hanya klien: bun ./client/build.mjs (bundling via @hatch/space-sdk/build)
```

Hasil build (`client/dist/`, `server/dist/`) sengaja tidak masuk repositori (lihat `.gitignore`).

## Menjalankan di server / produksi (VPS)

**Jujur saja: repositori ini belum dapat langsung di-deploy ke VPS sebagai aplikasi mandiri.** Kode server memakai runtime Muse secara langsung — `ctx.db` (basis data), `ctx.blobs` (penyimpanan berkas), dan `ctx.inference` (pembacaan foto) dari `@hatch/space-sdk` — sehingga `server/dist/actions.js` tidak bisa dijalankan begitu saja dengan `bun`/`node` di server sendiri.

Yang masih diperlukan sebelum CATETAMU bisa dilempar ke publik di server sendiri (belum ada di repositori ini):

1. **Server HTTP mandiri** yang menyajikan hasil build klien (`client/dist/`) dan memanggil aksi server (`server/dist/actions.js`).
2. **Basis data SQLite mandiri** (berkas `app.db`) beserta penerapan migrasi di `drizzle/` secara berurutan (0001–0007) — lihat bagian Migrasi di bawah.
3. **Penyimpanan berkas pengganti `ctx.blobs`** untuk foto buku tamu, bukti transfer, dan foto sampul undangan.
4. **Pengganti `ctx.inference`** untuk pembacaan foto — penyedia OCR yang dipakai aplikasi: Datalab/Chandra (utama), Gemini AI Studio (cadangan), Google Vision (terakhir), Tesseract CPU (darurat). Kunci API masing-masing diatur dari dalam aplikasi (Pengaturan / panel pemilik), bukan dari kode.
5. **Domain + HTTPS** (wajib untuk PWA dan agar tautan undangan digital dapat dibuka tamu) dan proses yang selalu berjalan (mis. systemd / process manager) di VPS.

Sampai pekerjaan di atas selesai, cara resmi menjalankan CATETAMU adalah sebagai web artifact di platform Muse.

## Konfigurasi environment

- **Tidak ada environment variable yang dibaca kode.** Pencarian di seluruh kode tidak menemukan `process.env` — tidak ada `.env` yang diperlukan untuk menjalankan aplikasi.
- **Kunci API OCR dan kredensial lain diatur dari dalam aplikasi** (halaman Pengaturan untuk kunci OCR per penyedia, panel pemilik untuk kunci API server) dan tersimpan di basis data aplikasi — **tidak ada kunci atau kredensial di dalam kode sumber ini, dan jangan pernah menulisnya di README, `.env`, atau commit.**
- Berkas `.env` dan `.env.*` sudah masuk `.gitignore` sebagai pengaman, begitu pula `app.db`, `app.db-*`, `blobs/`, dan `*.sqlite*` — basis data aplikasi dan berkas unggahan (foto buku tamu, bukti transfer, foto sampul) hidup di penyimpanan runtime dan **sengaja tidak disertakan** di repositori ini.
- Kata sandi akun tersimpan sebagai hash `salt:hash` SHA-256; token tautan undangan digital tersimpan hanya sebagai hash.

## Migrasi basis data

- Basis data: **SQLite** melalui Drizzle ORM; skema ada di `server/src/schema.ts`.
- Migrasi SQL ada di `drizzle/`, diterapkan **berurutan** sesuai `drizzle/meta/_journal.json`:

| Migrasi | Isi |
| --- | --- |
| `0001_initial.sql` | Tabel awal |
| `0002_skema_catetamu_tahap_1.sql` | Skema inti Tahap 1 (acara, orang, catatan tamu, hasil scan) |
| `0003_baris_draf_scan_tersimpan.sql` | Baris draf scan tersimpan di server |
| `0004_hash_foto_scan_untuk_deteksi_duplikat.sql` | Sidik jari foto untuk deteksi duplikat |
| `0005_paket_berbayar_dan_verifikasi_pembayaran.sql` | Paket berbayar & verifikasi pembayaran |
| `0006_tahap_3_akun_undangan_pengumuman_bantuan.sql` | Akun, undangan anggota, pengumuman, bantuan |
| `0007_undangan_digital_versi_2.sql` | Undangan digital Versi 2.0 |

- Di runtime Muse, migrasi diterapkan oleh platform; basis data baru dimulai kosong. Untuk deployment mandiri di masa depan, migrasi-migrasi ini harus diterapkan berurutan ke berkas SQLite sebelum aplikasi dijalankan.
- **Cadangkan `app.db` dan folder `blobs/` secara berkala** — keduanya tidak ada di repositori dan tidak dapat dipulihkan dari Git bila hilang.

## Cara memakai (singkat)

1. **Daftar / masuk**: buka halaman depan, tekan **Daftar** untuk membuat akun (satu akun = satu keluarga), atau **Masuk**. Di perangkat yang sudah pernah dipakai, tersedia tombol **Masuk sebagai Pemilik Perangkat**.
2. **Buat acara**: menu Acara → buat acara baru (nama, jenis: hajatan/khitanan/pernikahan/ulang tahun/lainnya, tanggal, lokasi).
3. **Pindai foto buku tamu**: dari detail acara, tekan **Pindai Foto**, pilih foto halaman buku tamu. Hasil bacaan masuk sebagai **draf** — periksa dan koreksi Nama, Alamat, dan Nominal di pratinjau, lalu tekan **Konfirmasi & Simpan**. Draf yang belum dikonfirmasi dapat dibuka lagi lewat "Draf Scan Belum Dikonfirmasi".
4. **Tambah manual**: menu Tambah Manual — hanya tiga kolom: Nama, Alamat, Nominal.
5. **Cari & rangkuman**: menu Cari untuk mencari tamu berdasarkan nama/alamat; menu Rangkuman menampilkan total nominal per orang lintas acara.
6. **Undangan digital (Versi 2.0)**: dari detail acara, buat undangan digital dari template, bagikan kode undangan lewat WhatsApp, dan tamu mengisi RSVP tanpa login lewat tautan yang sama. Setelah acara, tautkan tamu undangan ke catatan buku tamu lewat saran pencocokan nama.

## Tahapan pengembangan

| Tahap | Isi | Status |
| --- | --- | --- |
| Tahap 1 | Acara, scan + pratinjau + koreksi, draf tersimpan, entri manual, pencocokan nama pintar, cari, rangkuman, kuota scan gratis, deteksi data ganda | Selesai |
| Tahap 2 | Paket berbayar dinamis, pembelian via transfer bank, verifikasi manual pemilik, langganan aktif | Selesai |
| Tahap 3 | Akun & keluarga multi-tenant, undangan anggota per acara, ekspor Excel/PDF/CSV, fasilitas pemilik 5.16 (manajemen keluarga, pengumuman, laporan, bantuan dengan persetujuan) | Selesai |
| Versi 2.0 | Undangan digital: template pemilik server, kode umum & personal, RSVP tanpa login, daftar tamu, penautan ke buku tamu, tingkat gratis/premium | Selesai |

Seluruh tahapan di PRD v1.9 sudah dibangun. Rincian kebutuhan dan aturan bisnis setiap tahap ada di `docs/PRD.md`.
