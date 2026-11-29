ALTER TABLE `monitor_state` ADD `anomaly_alerted_at` integer;--> statement-breakpoint
ALTER TABLE `monitors` ADD `latency_anomaly` integer DEFAULT false NOT NULL;