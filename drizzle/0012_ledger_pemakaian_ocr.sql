CREATE TABLE `pemakaian_ocr` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`keluarga_id` integer DEFAULT 1 NOT NULL,
	`acara_id` integer,
	`scan_id` integer,
	`jenis` text NOT NULL,
	`status` text DEFAULT 'direservasi' NOT NULL,
	`created_at` integer NOT NULL,
	`selesai_pada` integer
);
--> statement-breakpoint
CREATE INDEX `pemakaian_ocr_keluarga_idx` ON `pemakaian_ocr` (`keluarga_id`,`status`);
--> statement-breakpoint
INSERT INTO `pemakaian_ocr` (`keluarga_id`, `acara_id`, `scan_id`, `jenis`, `status`, `created_at`, `selesai_pada`)
SELECT `keluarga_id`, `acara_id`, `id`, 'scan', 'selesai', `created_at`, `created_at` FROM `hasil_scan`;
