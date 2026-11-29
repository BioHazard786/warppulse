CREATE TABLE `snapshots` (
	`data` text NOT NULL,
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`incident_id` text NOT NULL,
	`location` text NOT NULL,
	`taken_at` integer NOT NULL,
	FOREIGN KEY (`incident_id`) REFERENCES `incidents`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `snapshots_incident_idx` ON `snapshots` (`incident_id`);--> statement-breakpoint
ALTER TABLE `monitors` ADD `container` text DEFAULT '' NOT NULL;