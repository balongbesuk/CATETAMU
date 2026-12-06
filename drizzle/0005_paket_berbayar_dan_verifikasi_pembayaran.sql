CREATE TABLE `permintaan_pembelian` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`keluarga_id` integer DEFAULT 1 NOT NULL,
	`paket_nama` text NOT NULL,
	`paket_jenis` text NOT NULL,
	`harga` integer,
	`masa_hari` integer,
	`nama_pembeli` text NOT NULL,
	`acara_id` integer REFERENCES `acara`(`id`),
	`bukti_blob_key` text,
	`status` text DEFAULT 'menunggu' NOT NULL,
	`catatan` text,
	`created_at` integer NOT NULL,
	`diputuskan_pada` integer
);
--> statement-breakpoint
CREATE TABLE `langganan_aktif` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`keluarga_id` integer DEFAULT 1 NOT NULL,
	`paket_nama` text NOT NULL,
	`paket_jenis` text NOT NULL,
	`acara_id` integer REFERENCES `acara`(`id`),
	`aktif_dari` integer NOT NULL,
	`aktif_sampai` integer NOT NULL,
	`permintaan_id` integer REFERENCES `permintaan_pembelian`(`id`),
	`created_at` integer NOT NULL
);
