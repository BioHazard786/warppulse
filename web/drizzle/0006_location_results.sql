CREATE TABLE `location_results` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`latency_ms` integer,
	`location` text NOT NULL,
	`monitor_id` text NOT NULL,
	`ok` integer NOT NULL,
	`ts` integer NOT NULL,
	FOREIGN KEY (`monitor_id`) REFERENCES `monitors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `location_results_monitor_ts_idx` ON `location_results` (`monitor_id`,`ts`);