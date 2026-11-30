ALTER TABLE `events` ADD `tv_code` text;--> statement-breakpoint
CREATE UNIQUE INDEX `events_tv_code_unique` ON `events` (`tv_code`);