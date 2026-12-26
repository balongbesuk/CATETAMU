# CATETAMU — Versi Server Mandiri (Standalone)

Folder ini berisi versi CATETAMU yang **berjalan sendiri di server
tanpa layanan Muse**: satu proses server HTTP melayani aplikasi web,
seluruh aksi aplikasi, database, dan penyimpanan foto. Kode fitur,
tampilan (halaman depan, login, dashboard mengikuti mockup), dan
tampilan mobile-nya **persis sama** dengan versi Muse — yang diganti
hanya tempat berjalannya:

| Kebutuhan | Di Muse | Di versi mandiri |
| --- | --- | --- |
| Server HTTP | Worker Muse | `server.ts` (Node.js / Bun, `node:http`) |
| Database | `ctx.db` Muse | SQLite lokal `data/catetamu.db` (drizzle + libsql, skema & migrasi 0001–0012 yang sama) |
| Foto scan / bukti transfer / foto sampul | `ctx.blobs` | Berkas lokal di `data/files/`, dilayani lewat `/files/…` |
| Baca foto buku tamu (OCR) | Mesin bawaan Muse | API **Datalab/Chandra** (utama) → **Gemini** (cadangan) → **Google Vision** (terakhir) |
| API key OCR | Diatur pemilik aplikasi | Diatur pemilik di **Panel Pemilik → Kunci API OCR Server**, atau lewat variabel lingkungan |

Tidak ada logika bisnis yang ditulis ulang: server mandiri memuat
`server/src/actions.ts` yang sama dan memanggilnya dengan konteks
pengganti lokal (`runtime.ts`).

Aplikasi ini juga **PWA**: manifest dan service worker disertakan
(`pwa/`), sehingga aplikasi dapat dipasang dari peramban HP ke layar
utama dan dibuka seperti aplikasi biasa, termasuk saat luring untuk
halaman yang sudah dibuka.

---

## Menjalankan di komputer sendiri (uji coba)

Yang dibutuhkan: **Bun 1.3.10+** (atau Node.js 22+ untuk menjalankan
hasil build), dan Git.

```bash
git clone <alamat-repo-catetamu>
cd CATETAMU/standalone
bun install
bun run build        # membangun aplikasi web (public/) + server (dist/server.mjs)
bun run start        # menjalankan dari sumber dengan Bun
```

Lalu buka `127.0.0.1:8787` di browser. Server **menolak berjalan**
tanpa `CATETAMU_KUNCI_PEMILIK` yang sah (acak, minimal 32 karakter,
bukan placeholder contoh). Untuk uji coba di mesin sendiri tanpa
kunci, jalankan eksplisit dengan `CATETAMU_MODE_LOKAL=1` — **mode
lokal** membuka semua fitur seperti di perangkat sendiri dan
**jangan** dipakai di internet.

Menjalankan hasil build dengan Node (tanpa Bun):

```bash
node dist/server.mjs
```

Di HP, buka lewat peramban lalu pilih "Pasang aplikasi" / "Tambahkan
ke layar utama" untuk memasang PWA-nya.

---

## Pengaturan lewat variabel lingkungan

| Variabel | Bawaan | Keterangan |
| --- | --- | --- |
| `PORT` | `8787` | Port internal server (reverse proxy / tunnel meneruskan ke sini) |
| `HOST` | `127.0.0.1` | Alamat dengar; biarkan `127.0.0.1` di belakang proxy |
| `CATETAMU_KUNCI_PEMILIK` | *(kosong)* | **Wajib.** Kunci rahasia pemilik aplikasi (acak, min. 32 karakter; placeholder contoh ditolak, server tidak berjalan) |
| `CATETAMU_URL_PUBLIK` | *(kosong)* | Alamat publik aplikasi, mis. `https://catetamu.domain-anda.id`. **Wajib untuk reset kata sandi** — tautan email dibangun dari sini, bukan dari peramban; kosong = email reset tidak dikirim |
| `CATETAMU_MODE_LOKAL` | *(kosong)* | `1` = mode lokal tanpa kunci pemilik, hanya mesin sendiri |
| `CATETAMU_DATA_DIR` | `<standalone>/data` | Lokasi database + foto |
| `CATETAMU_DIR` | folder kerja proses | Lokasi folder `standalone/` bila menjalankan bundle dari folder lain |
| `DATALAB_API_KEY` | – | Key Datalab/Chandra milik server (cadangan; key utama diatur dari dalam aplikasi) |
| `GEMINI_API_KEY` | – | Key Gemini milik server (cadangan) |
| `GOOGLE_VISION_API_KEY` | – | Key Google Vision milik server (cadangan) |
| `CATETAMU_MODEL_GEMINI` | *(otomatis)* | Model Gemini dipilih otomatis dari daftar model yang masih tersedia; isi variabel ini hanya untuk memaksa satu model tertentu |
| `GEMINI_API_URL` | alamat API Gemini | Alamat API Gemini (bawaan: endpoint `generativelanguage.googleapis.com`) |
| `DATALAB_API_URL` | alamat API Extract Datalab | Alamat API Datalab (bawaan: endpoint Extract Datalab `api/v1/extract`) |

Contoh lengkap ada di `.env.example`. Server membaca variabel dari
lingkungan proses (PM2/Supervisor mengaturnya), bukan dari berkas
`.env` secara langsung.

### Mode pemilik di server publik

Di Muse, Panel Pemilik aman karena hanya pemilik perangkat yang
membuka aplikasi. Di internet itu tidak cukup, jadi server mandiri
menambah dua gerbang bila `CATETAMU_KUNCI_PEMILIK` terisi:

1. **Aksi khusus pemilik** (pengaturan paket & API key, verifikasi
   pembayaran, beri/batalkan paket, panel pemilik, pengumuman,
   template undangan) hanya bisa dipanggil dari peramban yang sudah
   membuka mode pemilik.
2. **Data keluarga** hanya bisa diakses dengan login akun yang sah
   atau mode pemilik — mode "tanpa login = pemilik perangkat" tidak
   berlaku di server publik.

Cara membuka mode pemilik (sekali per peramban): buka alamat
formulir kunci pemilik di halaman Masuk (kunci dikirim lewat POST body, bukan URL).
Setelah itu Panel Pemilik dan seluruh aplikasi terbuka normal di
peramban tersebut selama 30 hari (cookie `HttpOnly`). Untuk
menutupnya lagi: buka `domain-kamu/pemilik/keluar`.

Aksi yang tetap publik (memang untuk tamu/umum): halaman undangan
digital + RSVP, daftar/masuk akun, daftar template, pengumuman, dan
pengaturan umum untuk seksi harga di halaman depan.

---

## OCR: Datalab / Chandra

Urutan jalur baca foto mengikuti PRD: **Datalab/Chandra → Gemini →
Google Vision**. Model Gemini dipilih otomatis dari daftar model yang
masih tersedia (model lama yang sudah dipensiunkan penyedia akan
dilewati); variabel `CATETAMU_MODEL_GEMINI` hanya untuk memaksa satu
model tertentu.

Kunci OCR diatur pemilik aplikasi:

- **Panel Pemilik → Kunci API OCR Server** (tersimpan terenkripsi di
  database, tidak pernah ditampilkan utuh kembali).
- Atau lewat variabel lingkungan `DATALAB_API_KEY`, `GEMINI_API_KEY`,
  `GOOGLE_VISION_API_KEY` (cadangan bila kunci belum diatur dari
  dalam aplikasi).

Kunci OCR per keluarga (pengguna gratis mengatur kunci sendiri) belum
tersedia — saat ini semua pemindaian memakai kunci server milik
pemilik aplikasi.

Bila scan gagal, sebab sebenarnya tercatat di log server (`pm2 logs
catetamu`) — mis. key belum diatur, key ditolak penyedia, atau kuota
habis. Jalur Google Vision adalah cadangan terakhir: ia membaca teks
lalu menguraikan baris secara sederhana, semua baris ditandai "perlu
diperiksa" — layar pratinjau + koreksi memang dirancang untuk itu.

---

## Email (SMTP) untuk lupa kata sandi

Pengguna yang lupa kata sandi dapat meminta tautan reset dari halaman Masuk (**Lupa kata sandi?**); tautan berlaku 60 menit dan sekali pakai, dan setelah reset semua sesi masuk lama dicabut. Email hanya terkirim bila pemilik mengatur SMTP di Panel Pemilik → Pengaturan → kartu **Email (SMTP) untuk Reset Kata Sandi** (host, port, pengguna, kata sandi, pengirim, keamanan STARTTLS/SSL/tanpa), lalu mengujinya dengan **Kirim Email Tes**. Contoh Gmail: host `smtp.gmail.com`, port `587`, STARTTLS, kata sandi aplikasi Gmail. Kata sandi SMTP tersimpan terenkripsi di database dan tidak pernah ditampilkan kembali; tanpa SMTP — atau tanpa `CATETAMU_URL_PUBLIK` (alamat publik aplikasi; tautan reset dibangun dari konfigurasi server, tidak pernah dari alamat kiriman peramban) — permintaan reset dijawab pesan generik dan tidak ada email terkirim.

## Memasang di server sendiri

Pemasangan lengkap (Bun → ambil kode → build → PM2 → buka ke
internet lewat Cloudflare Tunnel) dijelaskan langkah demi langkah di
[README utama, bagian Cara Memasang](../README.md#cara-memasang).
Yang khusus untuk versi mandiri:

- **Jalankan dengan PM2**: isi `CATETAMU_KUNCI_PEMILIK` di
  `ecosystem.config.cjs` dengan kunci acak milikmu (mis. hasil
  `openssl rand -hex 24`) sebelum start pertama, lalu:

  ```bash
  pm2 start ecosystem.config.cjs
  pm2 save
  pm2 startup   # ikuti perintah yang ditampilkan agar PM2 ikut menyala saat server reboot
  ```

  Periksa: `pm2 logs catetamu` menampilkan "CATETAMU versi mandiri
  berjalan" dan mode PUBLIK. Cek kesehatan:
  `curl 127.0.0.1:8787/healthz` →
  `{"ok":true,"layanan":"catetamu-mandiri"}`.
- **Alternatif Supervisor**: tambahkan program baru dengan isi dari
  `supervisor.conf` di folder ini (sesuaikan path-nya).
- **Reverse proxy**: aplikasi hanya perlu satu proxy ke
  `127.0.0.1:8787` — contoh blok Nginx ada di `nginx-catetamu.conf`
  (yang penting `client_max_body_size 30m;` karena foto dikirim
  sebagai base64, dan `proxy_read_timeout 180s;` karena OCR bisa
  ±2 menit). Cloudflare Tunnel dapat dipakai sebagai pengganti
  Nginx + HTTPS.
- **Ruang disk**: CATETAMU sendiri kecil (±250 MB termasuk
  dependensi), tetapi foto scan tersimpan di server — sisakan ruang
  yang cukup untuk `data/`.

---

## Memperbarui ke versi terbaru

Sebelum `git pull`, catat isi `CATETAMU_KUNCI_PEMILIK` di
`ecosystem.config.cjs` — templatnya ada di repo, tetapi isian
kunci aslimu tidak boleh tertimpa atau ter-commit. Bila `git pull` menolak karena file itu berubah, simpan
salinannya, selesaikan pull, lalu kembalikan kuncinya sebelum restart.

```bash
cd CATETAMU
git pull
cd standalone
bun install
bun run build
pm2 restart catetamu
```

Migrasi database baru (bila ada) diterapkan otomatis saat server
menyala; data di `data/` tidak tersentuh oleh `git pull` maupun build.

## Cadangan (backup)

Seluruh data pengguna hanya ada di folder **`data/`**:

- `data/catetamu.db` — database SQLite (acara, tamu, akun, paket, RSVP…)
- `data/files/` — foto scan, bukti transfer, foto sampul undangan

Cadangkan folder itu berkala (mis. salin ke penyimpanan lain). Untuk
memindahkan server: salin folder `data/` apa adanya ke pemasangan
baru, selesai.

## Pemecahan masalah

| Gejala | Periksa |
| --- | --- |
| Situs tampil "Aplikasi web belum dibangun" | `bun run build` belum dijalankan di folder `standalone/` |
| `502 Bad Gateway` (reverse proxy / tunnel) | Proses mati: `pm2 status`, `pm2 logs catetamu`; pastikan `PORT` di PM2 sama dengan target reverse proxy / tunnel |
| Scan selalu "belum berhasil dibaca" | `pm2 logs catetamu` mencatat sebab OCR sebenarnya (key belum diatur / ditolak / kuota). Atur key di Panel Pemilik → Kunci API OCR Server |
| Panel Pemilik menolak (403) | Isi kunci pemilik di formulir halaman Masuk di peramban yang sama; setelah mengubah kunci, restart dengan `pm2 delete catetamu` lalu `pm2 start ecosystem.config.cjs` (restart biasa tidak selalu memuat env baru) |
| Pengguna diminta masuk terus | Wajar di mode publik: tanpa login hanya halaman depan, undangan tamu, dan daftar/masuk yang terbuka |
| Unggahan foto gagal di tengah | Naikkan `client_max_body_size` reverse proxy menjadi `30m` |
| Port 8787 bentrok | Ubah `PORT` di `ecosystem.config.cjs` **dan** target reverse proxy / tunnel |

## Isi folder ini

| Berkas | Fungsi |
| --- | --- |
| `server.ts` | Server HTTP mandiri (aksi, berkas, statis, gerbang pemilik/login) |
| `runtime.ts` | Pengganti `ctx` Muse: blobs → berkas lokal, inference → OCR Datalab/Gemini/Vision |
| `migrate.ts` | Menjalankan migrasi `drizzle/0001–0012` ke SQLite lokal, aman diulang |
| `setup.mjs` | Menyiapkan salinan sumber `.build-src/` + tautan paket shim SDK |
| `shims/space-sdk/` | Paket pengganti lokal untuk impor `@hatch/space-sdk*` di kode aplikasi (defineAction, klien RPC, makro batas input) |
| `build-client.ts` / `build-server.ts` | Build aplikasi web ke `public/` dan server ke `dist/server.mjs` |
| `pwa/` | Manifest + service worker PWA (ikon, pasang ke layar utama) |
| `ecosystem.config.cjs` | Konfigurasi PM2 |
| `supervisor.conf` | Alternatif Supervisor |
| `nginx-catetamu.conf` | Contoh blok Nginx (reverse proxy) |
| `.env.example` | Daftar variabel lingkungan |
| `index.html` | Kerangka halaman untuk build klien mandiri |
