DROP TABLE entries;
--> statement-breakpoint
CREATE TABLE acara (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  keluarga_id INTEGER NOT NULL DEFAULT 1,
  nama TEXT NOT NULL,
  jenis TEXT NOT NULL,
  tanggal TEXT NOT NULL,
  lokasi TEXT,
  catatan TEXT,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE orang (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  keluarga_id INTEGER NOT NULL DEFAULT 1,
  nama TEXT NOT NULL,
  alamat TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE catatan_tamu (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  keluarga_id INTEGER NOT NULL DEFAULT 1,
  acara_id INTEGER NOT NULL REFERENCES acara(id),
  orang_id INTEGER NOT NULL REFERENCES orang(id),
  nama TEXT NOT NULL,
  alamat TEXT NOT NULL,
  nominal INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE hasil_scan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  keluarga_id INTEGER NOT NULL DEFAULT 1,
  acara_id INTEGER NOT NULL REFERENCES acara(id),
  foto_blob_key TEXT,
  status TEXT NOT NULL,
  jumlah_baris INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE pengaturan (
  kunci TEXT PRIMARY KEY,
  nilai TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE kredensial_ocr (
  penyedia TEXT PRIMARY KEY,
  kunci TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
