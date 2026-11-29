CREATE TABLE `incident_escalations` (
	`channel_id` text NOT NULL,
	`incident_id` text NOT NULL,
	`notified_at` integer NOT NULL,
	PRIMARY KEY(`incident_id`, `channel_id`),
	FOREIGN KEY (`channel_id`) REFERENCES `notification_channels`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`incident_id`) REFERENCES `incidents`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `notification_channels` ADD `escalate_after_minutes` integer DEFAULT 0 NOT NULL;