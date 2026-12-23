CREATE TABLE `token_reset_sandi` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`pengguna_id` integer NOT NULL,
	`berakhir_pada` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`pengguna_id`) REFERENCES `pengguna`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `token_reset_sandi_pengguna_idx` ON `token_reset_sandi` (`pengguna_id`);
