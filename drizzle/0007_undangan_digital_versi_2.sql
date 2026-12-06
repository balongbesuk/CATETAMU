CREATE TABLE `undangan_digital` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `keluarga_id` integer NOT NULL DEFAULT 1,
  `acara_id` integer NOT NULL REFERENCES `acara`(`id`),
  `template_id` text NOT NULL,
  `token_hash` text NOT NULL DEFAULT '',
  `versi_token` integer NOT NULL DEFAULT 1,
  `aktif` integer NOT NULL DEFAULT 1,
  `pengundang` text NOT NULL,
  `waktu` text,
  `tautan_peta` text,
  `pesan` text,
  `foto_blob_key` text,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tamu_undangan` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `keluarga_id` integer NOT NULL DEFAULT 1,
  `acara_id` integer NOT NULL REFERENCES `acara`(`id`),
  `undangan_id` integer NOT NULL REFERENCES `undangan_digital`(`id`),
  `nama` text NOT NULL,
  `alamat` text NOT NULL,
  `orang_id` integer REFERENCES `orang`(`id`),
  `token_hash` text NOT NULL DEFAULT '',
  `versi_token` integer NOT NULL DEFAULT 1,
  `rsvp_status` text NOT NULL DEFAULT 'belum',
  `rsvp_jumlah` integer,
  `rsvp_pesan` text,
  `rsvp_pada` integer,
  `catatan_id` integer REFERENCES `catatan_tamu`(`id`),
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `undangan_digital_token_hash_idx` ON `undangan_digital` (`token_hash`);
--> statement-breakpoint
CREATE INDEX `tamu_undangan_token_hash_idx` ON `tamu_undangan` (`token_hash`);
--> statement-breakpoint
CREATE INDEX `tamu_undangan_acara_idx` ON `tamu_undangan` (`acara_id`);
