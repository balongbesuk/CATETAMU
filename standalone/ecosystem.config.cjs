// Konfigurasi PM2 untuk CATETAMU versi mandiri di VPS.
//
// Pakai:  pm2 start ecosystem.config.cjs && pm2 save
// Log:    pm2 logs catetamu
//
// Isi CATETAMU_KUNCI_PEMILIK dengan kunci acak milikmu sendiri
// (minimal 32 karakter, mis. `openssl rand -hex 24`) SEBELUM
// menjalankan. Server menolak berjalan dengan placeholder contoh
// atau kunci yang lebih pendek. JANGAN commit file ini setelah
// kunci asli terisi. Kunci ini membuka
// Panel Pemilik: isi kunci ini di formulir halaman Masuk (dikirim lewat POST body, bukan URL).
// dan menggerbangi seluruh data dari akses tanpa login.
module.exports = {
  apps: [
    {
      name: "catetamu",
      script: "dist/server.mjs",
      // Ganti "node" menjadi "bun" bila ingin menjalankan bundle dengan
      // Bun: interpreter: "bun". Keduanya didukung; Node 22+ paling
      // sederhana karena sudah terpasang di aaPanel.
      interpreter: "node",
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      max_memory_restart: "512M",
      env: {
        NODE_ENV: "production",
        // Port internal — Nginx meneruskan (reverse proxy) ke sini.
        PORT: "8787",
        HOST: "127.0.0.1",
        CATETAMU_DIR: __dirname,
        // WAJIB diisi sebelum dipaparkan ke internet:
        CATETAMU_KUNCI_PEMILIK: "GANTI-DENGAN-KUNCI-RAHASIA-PEMILIK",
        // WAJIB untuk reset kata sandi: alamat publik aplikasi,
        // mis. "https://catetamu.domain-anda.id". Tautan reset email
        // dibangun dari sini, bukan dari peramban pengguna.
        CATETAMU_URL_PUBLIK: "",
        // Key OCR cadangan tingkat server (opsional — key utama diatur
        // dari dalam aplikasi di Pengaturan -> API Key OCR):
        // DATALAB_API_KEY: "",
        // GEMINI_API_KEY: "",
        // GOOGLE_VISION_API_KEY: "",
      },
    },
  ],
};
