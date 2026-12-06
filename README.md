# CATETAMU

Aplikasi web pencatat buku tamu acara (hajatan, khitanan, pernikahan, ulang tahun). Pindai foto buku tamu tulisan tangan jadi data Nama, Alamat, Nominal — supaya tidak perlu menebak berapa nominal yang pernah diberikan seseorang di acara sebelumnya.

Situs live: https://catetamu.galaxynet.my.id

Kebutuhan produk lengkap: [`docs/PRD.md`](docs/PRD.md) (PRD v1.9). Acuan tampilan: [`docs/desain/`](docs/desain/).

## Cara memakai

Dipakai lewat browser HP/komputer, tanpa instalasi.

1. **Daftar / Masuk** di halaman depan. Satu akun = satu keluarga. Ada tombol **Masuk sebagai Pemilik Perangkat** di perangkat yang sudah pernah dipakai.
2. **Buat acara**: Acara → acara baru (nama, jenis, tanggal, lokasi).
3. **Pindai foto**: dari detail acara → **Pindai Foto** → pilih foto halaman buku tamu. Hasilnya draf: periksa/koreksi Nama, Alamat, Nominal, lalu **Konfirmasi & Simpan**. Draf bisa dibuka lagi lewat "Draf Scan Belum Dikonfirmasi".
4. **Tambah Manual**: hanya Nama, Alamat, Nominal. Untuk amplop/transfer.
5. **Cari & Rangkuman**: Cari tamu by nama/alamat. Rangkuman = total nominal per orang lintas acara.
6. **Undangan digital**: buat dari template, bagikan kode via WhatsApp, tamu RSVP tanpa login. Setelah acara, tautkan tamu ke catatan buku tamu lewat saran pencocokan nama.
7. **Ekspor**: Excel, PDF, CSV.

## Fitur

- **Tahap 1**: acara, scan + pratinjau + koreksi, draf tersimpan, entri manual, pencocokan nama pintar (nama + alamat), cari, rangkuman, kuota scan 1.000 halaman gratis (diatur pemilik), kunci OCR per penyedia di Pengaturan (Datalab/Chandra, Gemini, Google Vision). Deteksi ganda: foto sama tidak dibaca ulang; baris sama (Nama + Alamat + Nominal) dicek sebelum simpan; isi mirip >10 baris memunculkan peringatan "sudah pernah di-upload".
- **Tahap 2**: paket dinamis (sekali pakai/bulanan/tahunan), beli via transfer bank + verifikasi manual pemilik, langganan menumpuk dari akhir masa aktif. Data tidak dihapus saat paket berakhir.
- **Tahap 3**: keluarga terisolasi (data tidak tercampur), undangan anggota per acara via kode (Gabung/Tolak; anggota hanya ubah data inputannya sendiri), ekspor Excel/PDF/CSV, fasilitas pemilik: dashboard, manajemen keluarga, kunci API server, pemberian paket manual, pengumuman, laporan, tiket bantuan (data keluarga hanya dilihat dengan persetujuan pemilik akun).
- **Versi 2.0**: undangan digital dari template pemilik server, kode umum & personal, RSVP tanpa login, daftar tamu dari data lama, gratis dibatasi template gratis + 100 tamu/acara; berbayar membuka template premium, foto sampul, tamu tanpa batas.
- **Tampilan**: mobile-first, bilah bawah di HP, tombol besar.

## Pasang sendiri (VPS)

Sudah dicoba langsung dan berhasil di VPS, 6 Des 2026 → https://catetamu.galaxynet.my.id

Butuh: VPS Linux, domain, akun Cloudflare + Zero Trust Tunnel yang sudah jalan. CATETAMU sendiri ±300–500 MB.

### 0. Cek disk

```bash
df -h
npm cache clean --force
apt-get clean
pip3 cache purge
```

Waktu itu: sisa 3,8 GB → 11 GB setelah bersih-bersih (cache Yarn 4,5 GB dihapus langsung karena perintah `yarn` tidak ada di server). Jangan hapus `node_modules` aplikasi lain, arsip backup, atau folder data aplikasi yang jalan.

### 1. Pasang Bun

```bash
curl -fsSL https://bun.com/install | bash
bun --version   # hasil waktu itu: 1.4.5, di /root/.bun/bin/bun
```

Kalau `bun` tidak dikenal, tutup-buka terminal lagi atau pakai `/root/.bun/bin/bun`.

### 2. Ambil kode

```bash
cd /www/wwwroot
git clone https://github.com/rtofreak/CATETAMU.git catetamu
cd catetamu/standalone
```

`standalone/` = versi yang jalan sendiri di server. Detail teknis: [`standalone/README.md`](standalone/README.md).

### 3. Build

```bash
bun install   # waktu itu: 216 paket
bun run build
```

Database SQLite lokal (`standalone/data/catetamu.db`) dibuat + migrasi 0001–0007 otomatis saat server pertama menyala.

### 4. Kunci pemilik

Di `standalone/ecosystem.config.cjs`, isi `CATETAMU_KUNCI_PEMILIK` dengan kunci acak buatanmu (min. 16 karakter):

```bash
openssl rand -hex 24
```

`interpreter`: `/root/.bun/bin/bun`. `PORT`: `8787`, `HOST`: `127.0.0.1`. Jangan pakai contoh kunci dari repo — itu publik. Panel Pemilik dibuka lewat `domain-kamu/pemilik?kunci=<kuncimu>`.

### 5. Jalankan dengan PM2

```bash
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup   # jalankan perintah yang ditampilkan, supaya PM2 ikut menyala saat server restart
pm2 status
pm2 logs catetamu
curl 127.0.0.1:8787
```

Log "CATETAMU versi mandiri berjalan" + `curl` mengembalikan halaman depan = aplikasi jalan (baru di dalam server).

### 6. Buka ke internet (Cloudflare Tunnel)

Bukan A record langsung, bukan Let's Encrypt — SSL diurus Cloudflare.

1. Cloudflare → Zero Trust → Networks → Tunnels → tunnel VPS-mu → Configure → Public Hostname → Add.
2. Hostname: subdomain CATETAMU-mu (mis. `catetamu.domain-kamu.id`). Service: `http://127.0.0.1:8787` (HTTP).
3. DNS domain itu: CNAME, Name `catetamu`, Target `<id-tunnel>.cfargotunnel.com`, Proxied.
4. Tunggu DNS menyebar, buka `https://subdomain-kamu`.

### 7. Atur kunci scan foto

1. Buka situs → halaman depan tampil.
2. Buka `domain-kamu/pemilik?kunci=<kuncimu>` sekali.
3. Pengaturan → API Key OCR → isi kunci Datalab. Jangan tulis kunci di kode/config/commit. Tanpa kunci ini scan gagal.
4. Coba pindai satu halaman buku tamu.

## Update & backup

```bash
cd /www/wwwroot/catetamu
git pull
cd standalone
bun install
bun run build
pm2 restart catetamu
```

Backup: salin folder `standalone/data/` berkala (`catetamu.db` + `files/` = seluruh data). Pindah server: salin folder `data/` itu ke pemasangan baru.

## Kalau ada masalah

| Gejala | Periksa |
| --- | --- |
| Halaman tidak tampil / tunnel error | Ingress tunnel sudah ditambah? (Langkah 6.) `pm2 status` harus `online` |
| 502 Bad Gateway | Proses mati: `pm2 logs catetamu`; PORT PM2 = service tunnel (8787) |
| "Aplikasi web belum dibangun" | `bun run build` belum dijalankan di `standalone/` |
| Scan selalu gagal | Kunci Datalab belum diatur (Pengaturan → API Key OCR); sebab sebenarnya di `pm2 logs catetamu` |
| Panel Pemilik 403 | Buka `/pemilik?kunci=…` di browser yang sama; isi kunci lalu `pm2 restart catetamu --update-env` |
| `bun` tidak dikenal | Pakai `/root/.bun/bin/bun`, atau buka ulang terminal |

## Teknologi & struktur

- Tampilan: React 19 + TypeScript, Tailwind CSS 4 (`client/`). Server: aksi bertipe + Zod, SQLite via Drizzle ORM (`server/`, migrasi `drizzle/` 0001–0007). Versi mandiri: `standalone/`. Ekspor: ExcelJS, pdf-lib. Bahasa Indonesia, nominal Rupiah.
- Semua tahap PRD v1.9 selesai dan live. Bukan aaPanel / bukan Cloudflare Tunnel? Sesuaikan Langkah 5–6; Langkah 0–4 dan 7 tetap sama.
