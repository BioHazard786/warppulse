CREATE TABLE `subscribers` (
	`confirmed_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`status_page_id` text NOT NULL,
	`target` text NOT NULL,
	`token` text NOT NULL,
	FOREIGN KEY (`status_page_id`) REFERENCES `status_pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `subscribers_token_unique` ON `subscribers` (`token`);--> statement-breakpoint
CREATE UNIQUE INDEX `subscribers_page_target_uidx` ON `subscribers` (`status_page_id`,`kind`,`target`);--> statement-breakpoint
ALTER TABLE `incident_updates` ADD `subscribers_notified_at` integer;--> statement-breakpoint
-- Existing history counts as already announced, so upgrading does not e-mail old incidents.
UPDATE `incident_updates` SET `subscribers_notified_at` = `created_at`;
