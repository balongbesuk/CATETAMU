CREATE TABLE `keluarga` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nama` text NOT NULL,
	`pemilik_pengguna_id` integer,
	`status` text DEFAULT 'aktif' NOT NULL,
	`alasan_nonaktif` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `keluarga` (`id`, `nama`, `pemilik_pengguna_id`, `status`, `alasan_nonaktif`, `created_at`) VALUES (1, 'Keluarga Utama', NULL, 'aktif', NULL, 1796534162741);
--> statement-breakpoint
CREATE TABLE `pengguna` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`keluarga_id` integer NOT NULL,
	`nama` text NOT NULL,
	`email` text NOT NULL,
	`kata_sandi_hash` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pengguna_email_unique` ON `pengguna` (`email`);
--> statement-breakpoint
CREATE TABLE `sesi_pengguna` (
	`token` text PRIMARY KEY NOT NULL,
	`pengguna_id` integer NOT NULL REFERENCES `pengguna`(`id`),
	`created_at` integer NOT NULL,
	`berakhir_pada` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `acara` ADD `anggota_boleh_ekspor` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `catatan_tamu` ADD `penginput_pengguna_id` integer REFERENCES `pengguna`(`id`);
--> statement-breakpoint
CREATE TABLE `undangan_acara` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`keluarga_id` integer DEFAULT 1 NOT NULL,
	`acara_id` integer NOT NULL REFERENCES `acara`(`id`),
	`token` text NOT NULL,
	`aktif` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`dinonaktifkan_pada` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `undangan_acara_token_unique` ON `undangan_acara` (`token`);
--> statement-breakpoint
CREATE TABLE `anggota_acara` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`keluarga_id` integer DEFAULT 1 NOT NULL,
	`acara_id` integer NOT NULL REFERENCES `acara`(`id`),
	`pengguna_id` integer NOT NULL REFERENCES `pengguna`(`id`),
	`undangan_id` integer REFERENCES `undangan_acara`(`id`),
	`status` text DEFAULT 'menunggu' NOT NULL,
	`created_at` integer NOT NULL,
	`diputuskan_pada` integer
);
--> statement-breakpoint
CREATE TABLE `pengumuman` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`judul` text NOT NULL,
	`isi` text NOT NULL,
	`sasaran` text DEFAULT 'semua' NOT NULL,
	`sasaran_paket` text,
	`sasaran_keluarga_id` integer,
	`mulai_pada` integer NOT NULL,
	`berhenti_pada` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pengumuman_ditutup` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`pengumuman_id` integer NOT NULL REFERENCES `pengumuman`(`id`),
	`pengguna_kunci` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tiket_bantuan` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`keluarga_id` integer DEFAULT 1 NOT NULL,
	`pengguna_id` integer REFERENCES `pengguna`(`id`),
	`nama_pengaju` text NOT NULL,
	`judul` text NOT NULL,
	`kategori` text NOT NULL,
	`uraian` text NOT NULL,
	`status` text DEFAULT 'baru' NOT NULL,
	`persetujuan` text DEFAULT 'belum' NOT NULL,
	`durasi_akses_jam` integer,
	`persetujuan_diminta_pada` integer,
	`persetujuan_diputuskan_pada` integer,
	`akses_berakhir_pada` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `balasan_tiket` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tiket_id` integer NOT NULL REFERENCES `tiket_bantuan`(`id`),
	`penulis` text NOT NULL,
	`isi` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pengembalian_dana` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`keluarga_id` integer DEFAULT 1 NOT NULL,
	`langganan_id` integer REFERENCES `langganan_aktif`(`id`),
	`paket_nama` text NOT NULL,
	`jumlah` integer,
	`alasan` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `log_tindakan_pemilik` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tindakan` text NOT NULL,
	`keluarga_id` integer,
	`rincian` text NOT NULL,
	`created_at` integer NOT NULL
);
