# CATETAMU

Aplikasi web pencatat buku tamu acara (hajatan, khitanan, pernikahan, ulang tahun, dan acara keluarga lainnya) berbahasa Indonesia. CATETAMU memindai foto halaman buku tamu tulisan tangan menjadi data terstruktur, menyediakan entri manual, pencarian tamu, pencocokan nama pintar, dan rangkuman nominal antar acara — sehingga penyelenggara acara tidak perlu lagi menebak berapa nominal yang pernah diberikan seseorang pada acara sebelumnya.

Situs live: https://catetamu.galaxynet.my.id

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

## Cara memasang sendiri (di VPS)

Cara di bawah ini **sudah dicoba langsung dan berhasil** di VPS pada 6 Desember 2026. Hasilnya: https://catetamu.galaxynet.my.id

Yang dipakai waktu itu:
- VPS Linux (Armbian, 4 core, RAM 1,87 GB), panel aaPanel 8, Nginx, Node v24
- Domain sendiri + akun Cloudflare yang sudah terhubung
- Cloudflare Zero Trust Tunnel yang sudah jalan di VPS itu

CATETAMU sendiri kecil: sekitar **300–500 MB** termasuk dependensi. Yang besar biasanya cache lama di server, bukan CATETAMU.

### Langkah 0 — Cek sisa disk dulu

```bash
df -h
```

Waktu itu disk hampir penuh: sisa 3,8 GB dari 29 GB. Yang dibersihkan hanya cache (file sementara yang aman dihapus):

```bash
npm cache clean --force
apt-get clean
pip3 cache purge
```

Cache Yarn (4,5 GB) juga dihapus — waktu itu perintah `yarn` tidak ada di server, jadi folder cache-nya dihapus langsung. Setelah dibersihkan, ruang kosong jadi 11 GB.

Jangan hapus: `node_modules` aplikasi lain, arsip backup, dan folder data aplikasi yang sedang jalan.

### Langkah 1 — Pasang Bun

Bun belum ada di server, jadi dipasang manual lewat Terminal (aaPanel → Terminal, atau SSH):

```bash
curl -fsSL https://bun.com/install | bash
```

Periksa:

```bash
bun --version
```

Hasilnya waktu itu: **Bun 1.4.5**, terpasang di `/root/.bun/bin/bun`. Kalau perintah `bun` tidak dikenal setelah instalasi, tutup terminal lalu buka lagi, atau pakai alamat lengkapnya `/root/.bun/bin/bun`.

### Langkah 2 — Ambil kode

```bash
cd /www/wwwroot
git clone https://github.com/rtofreak/CATETAMU.git catetamu
cd catetamu/standalone
```

Folder `standalone/` adalah versi CATETAMU yang jalan sendiri di server (tanpa layanan lain). Detail teknisnya ada di [`standalone/README.md`](standalone/README.md).

### Langkah 3 — Pasang paket & build

Masih di dalam folder `standalone/`:

```bash
bun install
bun run build
```

Waktu itu terpasang 216 paket. Build membuat tampilan di `public/` dan server di `dist/server.mjs`. Database (SQLite lokal di `standalone/data/catetamu.db`) dibuat dan dimigrasi otomatis saat server pertama kali menyala (migrasi 0001–0007).

### Langkah 4 — Isi kunci pemilik

Sebelum dijalankan di internet, isi dulu kunci pemilik di `standalone/ecosystem.config.cjs`:

- `CATETAMU_KUNCI_PEMILIK`: isi dengan kunci acak buatanmu sendiri, minimal 16 karakter. Contoh membuatnya:

```bash
openssl rand -hex 24
```

- `interpreter`: isi `/root/.bun/bin/bun`
- `PORT`: `8787`, `HOST`: `127.0.0.1` (biarkan seperti itu)

Jangan biarkan kunci pemilik berisi contoh dari repo — contoh itu sudah diketahui publik. Kunci ini yang membuka Panel Pemilik lewat `domain-kamu/pemilik?kunci=<kuncimu>`.

### Langkah 5 — Jalankan terus dengan PM2

Masih di folder `standalone/`:

```bash
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

`pm2 startup` menampilkan satu perintah lagi — jalankan perintah itu supaya PM2 ikut menyala kalau server restart.

Periksa:

```bash
pm2 status
pm2 logs catetamu
curl 127.0.0.1:8787
```

Kalau log menampilkan "CATETAMU versi mandiri berjalan" dan `curl` mengembalikan halaman depan, aplikasi sudah jalan — baru di dalam server, belum di internet.

### Langkah 6 — Buka ke internet lewat Cloudflare Tunnel

CATETAMU dibuka ke internet lewat **Cloudflare Zero Trust Tunnel**, bukan lewat alamat IP langsung. Cara ini sama dengan proyek lain di VPS ini, dan SSL diurus Cloudflare — tidak perlu pasang Let's Encrypt.

1. Buka dashboard Cloudflare → **Zero Trust → Networks → Tunnels** → pilih tunnel yang sudah jalan di VPS-mu → **Configure → Public Hostname** → **Add**.
2. Isi:
   - **Hostname**: subdomain CATETAMU-mu, mis. `catetamu.domain-kamu.id`
   - **Service**: `http://127.0.0.1:8787` (tipe HTTP)
3. Di menu **DNS** domain itu, buat record:
   - **Type**: CNAME
   - **Name**: `catetamu` (atau nama subdomainmu)
   - **Target**: `<id-tunnel>.cfargotunnel.com`
   - **Proxy status**: Proxied (awan oranye menyala)
4. Jangan pakai A record yang menunjuk langsung ke IP VPS — itu bukan cara yang dipakai proyek lain di server ini.

Tunggu sebentar sampai DNS menyebar, lalu buka `https://subdomain-kamu` di browser.

### Langkah 7 — Cek & atur kunci scan foto

1. Buka alamat CATETAMU-mu → halaman depan tampil.
2. Buka sekali `domain-kamu/pemilik?kunci=<kuncimu>` di browsermu → kamu masuk sebagai pemilik.
3. **Atur kunci Datalab** di **Pengaturan → API Key OCR**. Kunci diatur dari dalam aplikasi — jangan ditulis di kode, di file konfigurasi, atau di commit. Tanpa kunci ini, pindai foto akan gagal: waktu deploy pertama, scan belum bisa sampai kunci ini diatur.
4. Coba pindai satu halaman buku tamu untuk memastikan bacaan foto jalan.

### Memperbarui ke versi terbaru

```bash
cd /www/wwwroot/catetamu
git pull
cd standalone
bun install
bun run build
pm2 restart catetamu
```

Migrasi baru (bila ada) diterapkan otomatis saat server menyala. Data di `standalone/data/` tidak tersentuh.

### Cadangan (backup)

Seluruh data pengguna hanya ada di folder `standalone/data/`:

- `data/catetamu.db` — database (acara, tamu, akun, paket, RSVP…)
- `data/files/` — foto scan, bukti transfer, foto sampul undangan

Salin folder itu berkala ke tempat lain. Untuk pindah server: salin folder `data/` apa adanya ke pemasangan baru, selesai.

### Kalau ada masalah

| Gejala | Periksa |
| --- | --- |
| Halaman depan tidak tampil / tunnel error | Ingress tunnel sudah ditambahkan? (Langkah 6.) Cek juga `pm2 status` — proses harus `online` |
| `502 Bad Gateway` | Proses mati: `pm2 logs catetamu`; pastikan `PORT` di PM2 sama dengan service tunnel (8787) |
| Situs tampil "Aplikasi web belum dibangun" | `bun run build` belum dijalankan di folder `standalone/` |
| Scan selalu gagal | Kunci Datalab belum diatur di Pengaturan → API Key OCR; `pm2 logs catetamu` mencatat sebab sebenarnya |
| Panel Pemilik menolak (403) | Buka `/pemilik?kunci=…` di browser yang sama; pastikan kunci pemilik sudah diisi lalu `pm2 restart catetamu --update-env` |
| Perintah `bun` tidak dikenal | Pakai alamat lengkap `/root/.bun/bin/bun`, atau buka ulang terminal |

Detail teknis lengkap (variabel lingkungan, Supervisor sebagai pengganti PM2, contoh Nginx) ada di [`standalone/README.md`](standalone/README.md).

## Teknologi

- **Tampilan**: React 19 + TypeScript, TanStack Query, Tailwind CSS 4 (`client/`).
- **Server**: aksi server bertipe dengan validasi Zod, basis data SQLite melalui Drizzle ORM (`server/`), migrasi SQL di `drizzle/`.
- **Versi mandiri (VPS)**: server HTTP sendiri + SQLite lokal + berkas lokal di `standalone/`; OCR lewat API Datalab/Chandra → Gemini → Google Vision.
- **Ekspor**: ExcelJS (Excel) dan pdf-lib (PDF) di `server/src/ekspor.ts`.
- **Bahasa & zona**: seluruh antarmuka Bahasa Indonesia; nominal dalam Rupiah.

## Struktur folder

```
client/            Tampilan React (src/ berisi halaman & komponen)
server/            Aksi server, skema basis data, dan ekspor (src/)
standalone/        Versi server mandiri untuk VPS (server, PM2, Nginx, panduan)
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
| Deploy VPS | Versi server mandiri, PM2 di port 8787, Cloudflare Zero Trust Tunnel, situs live | Selesai |

Seluruh tahapan di PRD v1.9 sudah dibangun dan sudah live. Rincian kebutuhan dan aturan bisnis setiap tahap ada di `docs/PRD.md`.

## Catatan

Panduan pemasangan di atas sudah dicoba langsung di VPS dan berhasil — situs live: https://catetamu.galaxynet.my.id. Kalau servermu berbeda (bukan aaPanel / bukan Cloudflare Tunnel), sesuaikan Langkah 5–6 dengan caramu sendiri; Langkah 0–4 dan 7 tetap sama.
