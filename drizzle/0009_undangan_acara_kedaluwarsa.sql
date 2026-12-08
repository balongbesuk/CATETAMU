ALTER TABLE `undangan_acara` ADD COLUMN `berakhir_pada` integer;
--> statement-breakpoint
ALTER TABLE `undangan_acara` ADD COLUMN `versi_token` integer NOT NULL DEFAULT 1;
