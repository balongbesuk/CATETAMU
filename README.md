# CATETAMU

CATETAMU adalah aplikasi web untuk mencatat buku tamu acara, seperti hajatan, khitanan, pernikahan, dan ulang tahun. Foto halaman buku tamu tulisan tangan dipindai menjadi data Nama, Alamat, dan Nominal, sehingga nominal yang pernah diberikan seseorang pada acara sebelumnya dapat diketahui tanpa menebak.

Dokumentasi produk lengkap tersedia pada [`docs/PRD.md`](docs/PRD.md) (PRD v1.9; beberapa perubahan terbaru — PWA, keamanan, auto-scroll — belum masuk PRD). Acuan tampilan tersedia pada [`docs/desain/`](docs/desain/).

## Fitur

- **Acara**: pembuatan dan pengelolaan acara, termasuk tanggal, jenis, dan lokasi.
- **Pindai foto**: foto buku tamu dipindai menjadi draf yang dapat diperiksa dan dikoreksi sebelum disimpan. Draf tersimpan dan dapat dibuka kembali. Pemindaian menggunakan OCR Datalab (endpoint `/extract`, hasil ditunggu sampai selesai), dengan Gemini dan Google Vision sebagai cadangan.
- **Entri manual**: pencatatan Nama, Alamat, dan Nominal secara manual, misalnya untuk amplop dan transfer bank.
- **Pencocokan nama**: saran pencocokan berdasarkan nama dan alamat, dengan konfirmasi pengguna sebelum data ditautkan.
- **Pencarian dan rangkuman**: pencarian tamu berdasarkan nama atau alamat, serta total nominal per orang lintas acara.
- **Deteksi duplikat**: foto yang sama tidak dibaca ulang; baris dengan Nama, Alamat, dan Nominal yang sama diperiksa sebelum disimpan; isi yang mirip pada lebih dari 10 baris memunculkan peringatan.
- **Undangan digital**: undangan dari templat, dibagikan melalui kode WhatsApp, dengan RSVP tanpa akun. Tamu undangan dapat ditautkan ke catatan buku tamu setelah acara.
- **Ekspor**: data dapat diekspor ke Excel, PDF, dan CSV.
- **Paket berbayar**: paket sekali pakai, bulanan, atau tahunan, dibeli melalui transfer bank dengan verifikasi manual oleh pemilik aplikasi. Pemindaian memakai kunci OCR server yang diatur pemilik aplikasi, dibatasi kuota halaman gratis per keluarga. Data tetap tersimpan setelah masa paket berakhir.
- **Keluarga terpisah**: setiap keluarga memiliki data tersendiri. Anggota keluarga diundang per acara melalui kode undangan dan hanya dapat mengubah data yang diinputnya sendiri.
- **Gerbang masuk tunggal**: pengguna yang belum masuk diarahkan ke satu halaman Masuk. Setelah masuk, seluruh menu dapat dibuka tanpa diminta masuk berulang kali.
- **Menu terpisah**: pemilik aplikasi hanya melihat menu pemilik; pengguna keluarga hanya melihat menu keluarga.
- **Tema gelap dan terang**: tampilan dapat diganti melalui tombol tema; pilihan tersimpan dan berlaku pada semua halaman.
- **PWA**: aplikasi dapat dipasang ke layar utama telepon genggam dan dibuka seperti aplikasi biasa.
- **Lupa kata sandi**: pengguna meminta tautan reset lewat email (berlaku 60 menit, sekali pakai) dari halaman Masuk; perlu SMTP yang diatur pemilik (lihat Langkah 8).
- **Fasilitas pemilik**: dasbor pemilik, manajemen keluarga, permohonan langganan (setujui dan aktifkan, atau tolak dengan alasan), paket dan harga, pengelolaan kunci API OCR server, templat undangan, pengumuman, laporan, dan tiket bantuan. Data keluarga hanya dilihat dengan persetujuan pemilik akun.

## Cara Menggunakan

Aplikasi digunakan melalui peramban pada telepon genggam atau komputer, tanpa instalasi. Di telepon genggam, pilih "Pasang aplikasi"/"Tambahkan ke layar utama" dari menu peramban untuk memasangnya.

1. **Daftar atau masuk** pada halaman depan. Satu akun digunakan oleh satu keluarga. Pengguna yang belum masuk diarahkan ke satu halaman Masuk; setelah masuk, seluruh menu dapat dibuka tanpa diminta masuk berulang kali. Pemilik aplikasi masuk melalui Panel Pemilik (lihat Langkah 4 dan 7 pada Cara Memasang).
2. **Buat acara**: buka menu Acara, lalu buat acara baru dengan nama, jenis, tanggal, dan lokasi.
3. **Pindai foto**: dari detail acara, pilih **Pindai Foto**, lalu pilih foto halaman buku tamu. Bila belum ada acara, tombol Pindai Foto menampilkan peringatan dan tombol Buat Acara; setelah acara dibuat, panel pindai langsung terbuka. Periksa dan koreksi Nama, Alamat, dan Nominal pada draf, kemudian pilih **Konfirmasi & Simpan**. Draf yang belum dikonfirmasi dapat dibuka kembali melalui "Draf Scan Belum Dikonfirmasi".
4. **Tambah manual**: isi Nama, Alamat, dan Nominal, misalnya untuk amplop atau transfer bank.
5. **Cari dan rangkuman**: cari tamu berdasarkan nama atau alamat. Rangkuman menampilkan total nominal per orang lintas acara.
6. **Undangan digital**: buat undangan dari templat, bagikan kodenya melalui WhatsApp, dan tamu mengisi RSVP tanpa akun.
7. **Ekspor**: unduh data dalam format Excel, PDF, atau CSV.

## Cara Memasang

Bagian ini menjelaskan pemasangan CATETAMU pada server sendiri (VPS).

**Kebutuhan**: VPS Linux, domain, dan akun Cloudflare dengan Zero Trust Tunnel.

### 1. Pasang Bun

```bash
curl -fsSL https://bun.com/install | bash
bun --version
```

Apabila perintah `bun` tidak dikenali, tutup dan buka kembali terminal, atau gunakan jalur lengkap ke biner Bun.

### 2. Ambil kode sumber

```bash
git clone https://github.com/balongbesuk/CATETAMU.git
cd CATETAMU/standalone
```

Direktori `standalone/` berisi versi aplikasi yang berjalan mandiri di server. Detail teknis tersedia pada [`standalone/README.md`](standalone/README.md).

### 3. Bangun aplikasi

```bash
bun install
bun run build
```

Basis data SQLite lokal (`standalone/data/catetamu.db`) dibuat dan migrasinya (0001–0012) diterapkan secara otomatis saat server pertama kali dijalankan.

### 4. Atur kunci pemilik

Pada `standalone/ecosystem.config.cjs`, isi `CATETAMU_KUNCI_PEMILIK` dengan kunci acak (minimal 32 karakter; server menolak berjalan dengan kunci contoh atau yang lebih pendek):

```bash
openssl rand -hex 24
```

Konfigurasi: `PORT` adalah `8787` dan `HOST` adalah `127.0.0.1`. Build memakai Bun (Langkah 1 dan 3); server hasil build dijalankan PM2 dengan Node (`interpreter: "node"` di `ecosystem.config.cjs`; ganti ke `"bun"` bila ingin memakai Bun). Jangan menggunakan kunci contoh dari repositori. Panel Pemilik dibuka lewat formulir kunci pemilik di halaman Masuk (kunci dikirim lewat POST body, bukan URL).

### 5. Jalankan dengan PM2

```bash
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
pm2 status
pm2 logs catetamu
curl 127.0.0.1:8787
```

Perintah `pm2 startup` menampilkan perintah tambahan yang perlu dijalankan agar PM2 ikut menyala saat server dimulai ulang. Apabila `curl` mengembalikan halaman depan, aplikasi telah berjalan.

### 6. Buka ke internet melalui Cloudflare Tunnel

SSL ditangani oleh Cloudflare melalui tunnel.

Bila belum punya tunnel, buat dulu di Cloudflare: Zero Trust → Networks → Tunnels → Create a tunnel, lalu ikuti perintah pemasangan `cloudflared` yang ditampilkan.

1. Pada Cloudflare, buka Zero Trust → Networks → Tunnels, pilih tunnel server, lalu Configure → Public Hostname → Add.
2. Hostname: subdomain CATETAMU (contoh: `catetamu.domain-anda.id`). Service: `http://127.0.0.1:8787` (HTTP).
3. Pada DNS domain tersebut, buat CNAME dengan Name `catetamu` dan Target `<id-tunnel>.cfargotunnel.com`, dengan status Proxied.
4. Setelah DNS menyebar, buka `https://subdomain-anda`.

### 7. Atur kunci pemindaian foto

1. Isi kunci pemilik di formulir halaman Masuk satu kali pada peramban yang sama.
2. Buka Panel Pemilik → Kunci API OCR Server, lalu isi kunci Datalab. Kunci server ini dipakai seluruh pemindaian; pengguna gratis dibatasi kuota halaman, pengguna berbayar tanpa batas kuota selama paket aktif. Kunci tidak ditulis pada kode, konfigurasi, atau commit.
3. Pindai satu halaman buku tamu untuk menguji. Tanpa kunci server, pemindaian akan gagal.

### 8. Atur email (SMTP) untuk lupa kata sandi

Tanpa langkah ini, tautan reset kata sandi tidak terkirim (pengguna tetap melihat pesan generik yang sama). Selain SMTP, isi `CATETAMU_URL_PUBLIK` di `ecosystem.config.cjs` dengan alamat publik aplikasi (mis. `https://catetamu.domain-anda.id`) lalu jalankan ulang PM2 — tautan reset dibangun dari konfigurasi server ini, tidak pernah dari alamat yang dikirim peramban.

1. Buka Panel Pemilik → Pengaturan → kartu **Email (SMTP) untuk Reset Kata Sandi**.
2. Isi host, port, pengguna, kata sandi, pengirim, dan keamanan, lalu **Simpan SMTP**. Contoh Gmail: host `smtp.gmail.com`, port `587`, keamanan STARTTLS, pengguna alamat Gmail, kata sandi **aplikasi** Gmail (bukan kata sandi akun), pengirim alamat Gmail yang sama.
3. Isi email tujuan tes lalu tekan **Kirim Email Tes** untuk memastikan email benar-benar terkirim. Kata sandi SMTP tersimpan terenkripsi dan tidak pernah ditampilkan kembali; kosongkan kolomnya bila tidak ingin mengganti.

## Memperbarui dan Mencadangkan

Sebelum `git pull`, catat isi `CATETAMU_KUNCI_PEMILIK` di `ecosystem.config.cjs`. Bila `git pull` menolak karena file itu berubah, simpan salinannya, selesaikan pull, lalu kembalikan kunci tersebut sebelum `pm2 restart`.

Perintah pembaruan:

```bash
cd CATETAMU
git pull
cd standalone
bun install
bun run build
pm2 restart catetamu
```

Cadangan: salin folder `standalone/data/` secara berkala. Folder tersebut berisi `catetamu.db` dan `files/`, yaitu seluruh data aplikasi. Untuk pindah server, salin folder `data/` tersebut ke pemasangan baru.

## Pemecahan Masalah

| Gejala | Pemeriksaan |
| --- | --- |
| Halaman tidak tampil atau tunnel error | Periksa apakah ingress tunnel telah ditambahkan (Langkah 6) dan `pm2 status` menunjukkan `online`. |
| 502 Bad Gateway | Periksa `pm2 logs catetamu`; pastikan PORT pada PM2 sama dengan service tunnel (8787). |
| "Aplikasi web belum dibangun" | Jalankan `bun run build` pada direktori `standalone/`. |
| Pemindaian selalu gagal | Periksa apakah kunci Datalab telah diatur (Panel Pemilik → Kunci API OCR Server); periksa `pm2 logs catetamu` untuk penyebabnya. |
| Terlalu banyak percobaan masuk | Tunggu beberapa menit, lalu coba lagi. |
| Panel Pemilik 403 | Isi kunci pemilik di formulir halaman Masuk pada peramban yang sama; setelah mengubah kunci di `ecosystem.config.cjs`, jalankan `pm2 delete catetamu` lalu `pm2 start ecosystem.config.cjs` dan `pm2 save` — `pm2 restart` biasa (termasuk `--update-env`) tidak selalu mengambil nilai kunci yang baru. |
| `bun` tidak dikenal | Gunakan jalur lengkap ke biner Bun, atau buka ulang terminal. |

## Teknologi

- Antarmuka: React 19 dan TypeScript, Tailwind CSS 4 (`client/`).
- Server: aksi bertipe dengan Zod, SQLite melalui Drizzle ORM (`server/`, migrasi `drizzle/` 0001–0012), dijalankan PM2 dengan Node. Versi mandiri: `standalone/`.
- Ekspor: ExcelJS dan pdf-lib.
- Bahasa antarmuka: Indonesia; nominal dalam Rupiah.
