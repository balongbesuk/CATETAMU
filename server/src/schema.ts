// Skema CATETAMU (Tahap 1 — inti buku tamu; Tahap 2 — paket berbayar;
// Tahap 3 — akun & undangan anggota per acara, ekspor Excel/PDF, dan
// fasilitas pemilik PRD 5.16).
//
// Setiap baris data tamu membawa keluarga_id (tenant) sesuai aturan
// isolasi antar keluarga pada PRD Bagian 5.9. Keluarga bawaan (id = 1)
// adalah keluarga pemilik perangkat yang datanya sudah ada sejak Tahap 1;
// akun yang mendaftar lewat halaman Akun mendapat keluarga sendiri,
// sehingga acara miliknya terpisah penuh dari acara keluarga yang ia
// bantu sebagai anggota (PRD 5.14 butir 6).

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const KELUARGA_BAWAAN = 1;

// Satu keluarga pengguna layanan (tenant). Baris id = 1 dibuat oleh
// migrasi 0006 karena seluruh data Tahap 1–2 sudah menunjuk ke
// keluarga_id = 1; pemiliknya adalah pemilik perangkat (mode tanpa login).
export const keluarga = sqliteTable("keluarga", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nama: text("nama").notNull(),
  // Akun pemilik keluarga ini; kosong untuk keluarga bawaan yang
  // dikelola langsung oleh pemilik perangkat tanpa akun terpisah.
  pemilikPenggunaId: integer("pemilik_pengguna_id"),
  status: text("status", { enum: ["aktif", "dinonaktifkan"] })
    .notNull()
    .default("aktif"),
  alasanNonaktif: text("alasan_nonaktif"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Akun pengguna di dalam aplikasi (PRD 5.14: calon anggota wajib login
// atau mendaftar sebelum dapat menekan Gabung pada undangan acara).
export const pengguna = sqliteTable("pengguna", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // Keluarga milik akun ini sendiri (ruang data pribadinya).
  keluargaId: integer("keluarga_id").notNull(),
  nama: text("nama").notNull(),
  email: text("email").notNull().unique(),
  // Kata sandi tersimpan sebagai "salt:hash" SHA-256, tidak pernah polos.
  kataSandiHash: text("kata_sandi_hash").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Sesi login: token acak yang disimpan klien dan dikirim pada setiap
// aksi. Pemilik aplikasi dapat mencabut seluruh sesi satu keluarga
// (atur ulang akses, PRD 5.16.2) dengan menghapus baris-barisnya.
export const sesiPengguna = sqliteTable("sesi_pengguna", {
  token: text("token").primaryKey(),
  penggunaId: integer("pengguna_id")
    .notNull()
    .references(() => pengguna.id),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  berakhirPada: integer("berakhir_pada", { mode: "timestamp_ms" }).notNull(),
});

// Token lupa kata sandi: hanya hash SHA-256 token yang disimpan
// (pola sama dengan token sesi), berlaku 60 menit, sekali pakai.
// Baris yang sudah tidak berlaku tapi dibuat <1 jam lalu sengaja
// dipertahankan sebagai penanda batas 3 permintaan per jam.
export const tokenResetSandi = sqliteTable("token_reset_sandi", {
  tokenHash: text("token_hash").primaryKey(),
  penggunaId: integer("pengguna_id")
    .notNull()
    .references(() => pengguna.id),
  berakhirPada: integer("berakhir_pada", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const acara = sqliteTable("acara", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keluargaId: integer("keluarga_id").notNull().default(KELUARGA_BAWAAN),
  nama: text("nama").notNull(),
  jenis: text("jenis", {
    enum: ["hajatan", "khitanan", "pernikahan", "ulang_tahun", "lainnya"],
  }).notNull(),
  // Tanggal kalender acara, format YYYY-MM-DD (tanpa zona waktu).
  tanggal: text("tanggal").notNull(),
  lokasi: text("lokasi"),
  catatan: text("catatan"),
  // Izin dari pemilik acara: anggota keluarga yang membantu acara ini
  // boleh mengekspor data acara ini (PRD 5.13). Bawaan: tidak boleh.
  anggotaBolehEkspor: integer("anggota_boleh_ekspor", { mode: "boolean" })
    .notNull()
    .default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const orang = sqliteTable("orang", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keluargaId: integer("keluarga_id").notNull().default(KELUARGA_BAWAAN),
  nama: text("nama").notNull(),
  alamat: text("alamat").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const catatanTamu = sqliteTable("catatan_tamu", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keluargaId: integer("keluarga_id").notNull().default(KELUARGA_BAWAAN),
  acaraId: integer("acara_id")
    .notNull()
    .references(() => acara.id),
  orangId: integer("orang_id")
    .notNull()
    .references(() => orang.id),
  // Nama/alamat sebagaimana tercatat pada acara ini (bisa sedikit berbeda
  // ejaan antar acara); orang_id adalah identitas yang menyatukan riwayat.
  nama: text("nama").notNull(),
  alamat: text("alamat").notNull(),
  nominal: integer("nominal").notNull(),
  // Akun yang menginput catatan ini (PRD 5.14: anggota hanya boleh
  // mengubah/menghapus data yang dia input sendiri). Kosong = diinput
  // oleh pemilik acara / pemilik perangkat.
  penginputPenggunaId: integer("penginput_pengguna_id").references(
    () => pengguna.id,
  ),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const hasilScan = sqliteTable("hasil_scan", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keluargaId: integer("keluarga_id").notNull().default(KELUARGA_BAWAAN),
  acaraId: integer("acara_id")
    .notNull()
    .references(() => acara.id),
  fotoBlobKey: text("foto_blob_key"),
  // Sidik jari isi berkas foto, untuk mendeteksi foto yang sama
  // diunggah ulang. Kosong pada scan lama dari sebelum fitur ini ada.
  fotoHash: text("foto_hash"),
  status: text("status", { enum: ["draf", "terkonfirmasi"] }).notNull(),
  jumlahBaris: integer("jumlah_baris").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Ledger pemakaian OCR (append-only): satu baris per panggilan OCR
// berbayar (scan baru maupun baca ulang), ditulis SEBELUM OCR dipanggil
// sebagai reservasi kuota dan tidak pernah dihapus saat draf dibuang
// atau acara dihapus — kuota gratis tidak bisa dikembalikan dengan
// menghapus data. Status "gagal" (OCR gagal total) tidak terhitung
// kuota; "direservasi" dan "selesai" terhitung.
export const pemakaianOcr = sqliteTable("pemakaian_ocr", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keluargaId: integer("keluarga_id").notNull().default(KELUARGA_BAWAAN),
  acaraId: integer("acara_id"),
  scanId: integer("scan_id"),
  jenis: text("jenis", { enum: ["scan", "baca_ulang"] }).notNull(),
  status: text("status", {
    enum: ["direservasi", "selesai", "gagal"],
  })
    .notNull()
    .default("direservasi"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  selesaiPada: integer("selesai_pada", { mode: "timestamp_ms" }),
});

// Baris-baris hasil bacaan scan yang masih berstatus draf. Disimpan di
// server sejak scan berhasil agar draf dapat ditutup dan dibuka lagi
// kapan pun sampai pengguna mengonfirmasi atau membuangnya.
export const barisDrafScan = sqliteTable("baris_draf_scan", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keluargaId: integer("keluarga_id").notNull().default(KELUARGA_BAWAAN),
  scanId: integer("scan_id")
    .notNull()
    .references(() => hasilScan.id),
  nama: text("nama").notNull(),
  alamat: text("alamat").notNull(),
  // Nominal boleh kosong pada draf (bacaan belum terbaca / belum diisi).
  nominal: integer("nominal"),
  yakin: integer("yakin", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const pengaturan = sqliteTable("pengaturan", {
  kunci: text("kunci").primaryKey(),
  nilai: text("nilai").notNull(),
});

export const kredensialOcr = sqliteTable("kredensial_ocr", {
  penyedia: text("penyedia", {
    enum: ["datalab", "gemini", "google_vision"],
  }).primaryKey(),
  kunci: text("kunci").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Permintaan pembelian paket berbayar (Tahap 2, PRD 5.15). Pengguna
// mengajukan setelah transfer bank; pemilik aplikasi memverifikasi
// secara manual (setujui / tolak). Definisi paket disalin (snapshot)
// dari pengaturan saat pengajuan, agar perubahan harga/masa berlaku
// oleh pemilik sesudahnya tidak mengubah permintaan yang sudah masuk.
export const permintaanPembelian = sqliteTable("permintaan_pembelian", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keluargaId: integer("keluarga_id").notNull().default(KELUARGA_BAWAAN),
  paketNama: text("paket_nama").notNull(),
  paketJenis: text("paket_jenis", {
    enum: ["sekali_pakai", "bulanan", "tahunan"],
  }).notNull(),
  // Snapshot harga & masa berlaku dari definisi paket saat pengajuan;
  // harga boleh kosong bila pemilik belum mengatur harga paket itu.
  harga: integer("harga"),
  masaHari: integer("masa_hari"),
  namaPembeli: text("nama_pembeli").notNull(),
  // Paket sekali pakai terikat pada satu acara; paket lain berlaku
  // untuk seluruh acara (acara_id kosong).
  acaraId: integer("acara_id").references(() => acara.id),
  // Bukti transfer opsional, disimpan sebagai blob; hanya key-nya di DB.
  buktiBlobKey: text("bukti_blob_key"),
  status: text("status", {
    enum: ["menunggu", "disetujui", "ditolak", "dibatalkan"],
  })
    .notNull()
    .default("menunggu"),
  // Alasan penolakan dari pemilik, ditampilkan ke pengaju.
  catatan: text("catatan"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  diputuskanPada: integer("diputuskan_pada", { mode: "timestamp_ms" }),
});

// ---------- Tahap 3: undangan anggota, pengumuman, bantuan ----------

// Tautan undangan khusus untuk SATU acara (PRD 5.14). Token acak
// dibagikan pemilik acara lewat WhatsApp dan sebagainya; membuka
// tautan saja tidak membuka data — calon anggota wajib login dan
// menekan Gabung. Tautan dapat dinonaktifkan / dibuat ulang kapan saja
// (membuat ulang menonaktifkan token lama).
export const undanganAcara = sqliteTable("undangan_acara", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keluargaId: integer("keluarga_id").notNull().default(KELUARGA_BAWAAN),
  acaraId: integer("acara_id")
    .notNull()
    .references(() => acara.id),
  // SHA-256 token ("sha256:<heks>") pada baris baru; token polos 12
  // karakter pada baris lama tetap dikenali dan di-upgrade ke hash saat
  // pertama dipakai (lihat openInvitation).
  token: text("token").notNull().unique(),
  aktif: integer("aktif", { mode: "boolean" }).notNull().default(true),
  // Token baru berlaku 30 hari; kosong = tanpa kedaluwarsa (baris lama
  // yang tokennya sudah beredar sebelum fitur ini ada).
  berakhirPada: integer("berakhir_pada", { mode: "timestamp_ms" }),
  // Versi token untuk penurunan deterministik (lihat
  // turunkanTokenUndanganAcara): membuat tautan baru menaikkan versi
  // sehingga token lama mati, dan pemilik tetap bisa menampilkan token
  // aktif tanpa token polos tersimpan.
  versiToken: integer("versi_token").notNull().default(1),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  dinonaktifkanPada: integer("dinonaktifkan_pada", {
    mode: "timestamp_ms",
  }),
});

// Keanggotaan satu akun pada satu acara keluarga lain. Status
// "menunggu" adalah notifikasi undangan di dalam aplikasi (muncul
// setelah calon anggota membuka tautan sambil login); "aktif" setelah
// menekan Gabung; "ditolak" bila calon anggota menolak; "dicabut" bila
// pemilik acara mencabut akses — data yang sudah diinput anggota tetap
// tersimpan pada acara pemiliknya (PRD 5.14 butir 7).
export const anggotaAcara = sqliteTable("anggota_acara", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keluargaId: integer("keluarga_id").notNull().default(KELUARGA_BAWAAN),
  acaraId: integer("acara_id")
    .notNull()
    .references(() => acara.id),
  penggunaId: integer("pengguna_id")
    .notNull()
    .references(() => pengguna.id),
  undanganId: integer("undangan_id").references(() => undanganAcara.id),
  status: text("status", {
    enum: ["menunggu", "aktif", "ditolak", "dicabut"],
  })
    .notNull()
    .default("menunggu"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  diputuskanPada: integer("diputuskan_pada", { mode: "timestamp_ms" }),
});

// Pengumuman satu arah dari pemilik aplikasi ke pengguna (PRD 5.16.5):
// judul, isi, jendela tampil, dan sasaran (semua keluarga, keluarga
// pada paket tertentu, atau satu keluarga tertentu).
export const pengumuman = sqliteTable("pengumuman", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  judul: text("judul").notNull(),
  isi: text("isi").notNull(),
  sasaran: text("sasaran", { enum: ["semua", "paket", "keluarga"] })
    .notNull()
    .default("semua"),
  // Nama paket sasaran bila sasaran = "paket"; id keluarga sasaran
  // bila sasaran = "keluarga".
  sasaranPaket: text("sasaran_paket"),
  sasaranKeluargaId: integer("sasaran_keluarga_id"),
  mulaiPada: integer("mulai_pada", { mode: "timestamp_ms" }).notNull(),
  berhentiPada: integer("berhenti_pada", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Catatan pengumuman yang sudah ditutup (dibaca) oleh satu akun, agar
// banner tidak tampil lagi untuk akun tersebut. pengguna_kunci adalah
// id pengguna sebagai teks, atau "perangkat" untuk pemilik perangkat.
export const pengumumanDitutup = sqliteTable("pengumuman_ditutup", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  pengumumanId: integer("pengumuman_id")
    .notNull()
    .references(() => pengumuman.id),
  penggunaKunci: text("pengguna_kunci").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Tiket bantuan / dukungan (PRD 5.16.7). Persetujuan melihat data
// adalah syarat keras: pemilik aplikasi hanya dapat melihat isi data
// keluarga pelapor bila pemilik akun menyetujui permintaan di dalam
// tiket, untuk jangka waktu yang dinyatakan, dan akses itu dicatat.
export const tiketBantuan = sqliteTable("tiket_bantuan", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keluargaId: integer("keluarga_id").notNull().default(KELUARGA_BAWAAN),
  // Akun pembuat tiket; kosong bila dibuat pemilik perangkat tanpa login.
  penggunaId: integer("pengguna_id").references(() => pengguna.id),
  namaPengaju: text("nama_pengaju").notNull(),
  judul: text("judul").notNull(),
  kategori: text("kategori", {
    enum: ["akun", "paket", "scan", "fitur", "lainnya"],
  }).notNull(),
  uraian: text("uraian").notNull(),
  status: text("status", {
    enum: ["baru", "ditangani", "menunggu_pengguna", "selesai"],
  })
    .notNull()
    .default("baru"),
  persetujuan: text("persetujuan", {
    enum: ["belum", "diminta", "disetujui", "ditolak"],
  })
    .notNull()
    .default("belum"),
  // Jangka waktu akses dukungan yang diminta pemilik (jam), dinyatakan
  // saat permintaan persetujuan dibuat.
  durasiAksesJam: integer("durasi_akses_jam"),
  persetujuanDimintaPada: integer("persetujuan_diminta_pada", {
    mode: "timestamp_ms",
  }),
  persetujuanDiputuskanPada: integer("persetujuan_diputuskan_pada", {
    mode: "timestamp_ms",
  }),
  // Akhir jendela akses dukungan yang disetujui; lewat dari ini akses
  // berakhir otomatis.
  aksesBerakhirPada: integer("akses_berakhir_pada", {
    mode: "timestamp_ms",
  }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const balasanTiket = sqliteTable("balasan_tiket", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tiketId: integer("tiket_id")
    .notNull()
    .references(() => tiketBantuan.id),
  // "pengguna" = pemilik akun / anggota pelapor; "pemilik" = pemilik
  // aplikasi yang menjawab dari panel pemilik.
  penulis: text("penulis", { enum: ["pengguna", "pemilik"] }).notNull(),
  isi: text("isi").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Pengembalian dana saat pemilik membatalkan paket aktif (PRD 5.16.4):
// dana dikembalikan di luar aplikasi lewat transfer balik; baris ini
// mencatat jumlah dan alasannya agar laporan pemilik menampilkan total
// bersih dengan benar (PRD 5.16.6).
export const pengembalianDana = sqliteTable("pengembalian_dana", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keluargaId: integer("keluarga_id").notNull().default(KELUARGA_BAWAAN),
  langgananId: integer("langganan_id").references(() => langgananAktif.id),
  paketNama: text("paket_nama").notNull(),
  jumlah: integer("jumlah"),
  alasan: text("alasan").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Catatan tindakan pemilik aplikasi (PRD 5.16.2/5.16.4/5.16.7): siapa
// (selalu pemilik aplikasi pada build ini), kapan, keluarga/akun mana,
// tindakan apa, dan alasannya — termasuk setiap akses dukungan yang
// disetujui pada tiket bantuan.
export const logTindakanPemilik = sqliteTable("log_tindakan_pemilik", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tindakan: text("tindakan").notNull(),
  keluargaId: integer("keluarga_id"),
  rincian: text("rincian").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// ---------- Versi 2.0: undangan digital (PRD 5.11) ----------

// Satu undangan digital untuk satu acara. Template dipilih dari
// kumpulan template global milik pemilik server (disimpan di tabel
// pengaturan, kunci "template_undangan_json"); isi yang diisi pengguna
// adalah milik keluarganya. Tautan undangan bersifat acak dan sulit
// ditebak: yang disimpan di basis data hanyalah HASH tokennya
// (token_hash); token utuh diturunkan ulang untuk pemilik dari kunci
// rahasia server + id baris + versi token, sehingga pemilik dapat
// menyalin tautan kapan pun tanpa token polos tersimpan. Membuat ulang
// tautan menaikkan versi_token dan mematikan token lama.
export const undanganDigital = sqliteTable("undangan_digital", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keluargaId: integer("keluarga_id").notNull().default(KELUARGA_BAWAAN),
  acaraId: integer("acara_id")
    .notNull()
    .references(() => acara.id),
  // Id template pada daftar template global pemilik server.
  templateId: text("template_id").notNull(),
  // SHA-256 hex dari token tautan umum undangan ini.
  tokenHash: text("token_hash").notNull().default(""),
  versiToken: integer("versi_token").notNull().default(1),
  // Awalan token yang mengikuti judul acara saat token dibuat
  // (mis. "KHITAN-VIRZA"); dibekukan di sini supaya tautan yang sudah
  // beredar tidak berubah bila judul acara diubah belakangan.
  awalanToken: text("awalan_token"),
  aktif: integer("aktif", { mode: "boolean" }).notNull().default(true),
  // Nama pengundang / yang berhajat sebagaimana tampil di undangan.
  pengundang: text("pengundang").notNull(),
  // Waktu acara sebagai teks bebas (mis. "Pukul 09.00 – 12.00 WIB");
  // tanggal diambil dari tanggal acara.
  waktu: text("waktu"),
  tautanPeta: text("tautan_peta"),
  // Pesan / sambutan tambahan dari pengundang.
  pesan: text("pesan"),
  // Foto sampul undangan (fitur premium); hanya key blob di DB.
  fotoBlobKey: text("foto_blob_key"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Satu tamu pada daftar tamu undangan satu acara. Daftar ini adalah
// daftar yang DIHARAPKAN datang — bukan Catatan Tamu dan tidak
// menciptakan nominal apa pun. Setiap tamu memiliki tautan personal
// (hash tokennya tersimpan, sama seperti undanganDigital) untuk
// membuka undangan dan memberi RSVP tanpa login. Setelah acara,
// catatanId menautkan tamu ini ke Catatan Tamu hasil scan / entri
// manual pada acara dan keluarga yang sama, lewat pencocokan nama
// pintar yang dikonfirmasi pengguna (PRD 5.11).
export const tamuUndangan = sqliteTable("tamu_undangan", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keluargaId: integer("keluarga_id").notNull().default(KELUARGA_BAWAAN),
  acaraId: integer("acara_id")
    .notNull()
    .references(() => acara.id),
  undanganId: integer("undangan_id")
    .notNull()
    .references(() => undanganDigital.id),
  nama: text("nama").notNull(),
  alamat: text("alamat").notNull(),
  // Bila tamu diambil dari data Orang yang sudah ada di keluarga ini.
  orangId: integer("orang_id").references(() => orang.id),
  // SHA-256 hex dari token tautan personal tamu ini.
  tokenHash: text("token_hash").notNull().default(""),
  versiToken: integer("versi_token").notNull().default(1),
  // Awalan token yang mengikuti judul acara saat token dibuat
  // (lihat undanganDigital.awalanToken).
  awalanToken: text("awalan_token"),
  // 1 = baris dibuat lewat RSVP tautan umum (submitRsvp tanpa
  // tautan personal), 0 = ditambahkan pengundang. Dipakai untuk
  // batas tamu baru dari tautan umum (20 per undangan) — tamu
  // undangan biasa yang menjawab cepat setelah ditambahkan tidak
  // boleh ikut terhitung.
  dariTautanUmum: integer("dari_tautan_umum").notNull().default(0),
  rsvpStatus: text("rsvp_status", {
    enum: ["belum", "hadir", "tidak_hadir", "belum_pasti"],
  })
    .notNull()
    .default("belum"),
  // Jumlah orang yang ikut, diisi tamu saat RSVP (opsional).
  rsvpJumlah: integer("rsvp_jumlah"),
  // Pesan / ucapan dari tamu saat RSVP (opsional).
  rsvpPesan: text("rsvp_pesan"),
  rsvpPada: integer("rsvp_pada", { mode: "timestamp_ms" }),
  // Catatan Tamu yang tertaut setelah acara (pencocokan nama pintar,
  // dikonfirmasi pengguna). Kosong = belum tertaut.
  catatanId: integer("catatan_id").references(() => catatanTamu.id),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Paket berbayar yang sedang/ pernah aktif untuk keluarga ini. Data
// pengguna TIDAK pernah dihapus saat masa berlaku habis — baris ini
// hanya menandai jendela akses premium (PRD 5.15).
export const langgananAktif = sqliteTable("langganan_aktif", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  keluargaId: integer("keluarga_id").notNull().default(KELUARGA_BAWAAN),
  paketNama: text("paket_nama").notNull(),
  paketJenis: text("paket_jenis", {
    enum: ["sekali_pakai", "bulanan", "tahunan"],
  }).notNull(),
  // Kosong = berlaku untuk semua acara keluarga ini.
  acaraId: integer("acara_id").references(() => acara.id),
  aktifDari: integer("aktif_dari", { mode: "timestamp_ms" }).notNull(),
  aktifSampai: integer("aktif_sampai", { mode: "timestamp_ms" }).notNull(),
  // Permintaan pembelian yang menjadi sumber pengaktifan; kosong bila
  // diberikan langsung oleh pemilik lewat panel pemilik.
  permintaanId: integer("permintaan_id").references(
    () => permintaanPembelian.id,
  ),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
