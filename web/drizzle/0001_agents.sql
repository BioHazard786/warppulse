CREATE TABLE `agents` (
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`last_seen_at` integer,
	`location` text NOT NULL,
	`name` text NOT NULL,
	`organization_id` text NOT NULL,
	`token_hash` text NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agents_token_hash_unique` ON `agents` (`token_hash`);--> statement-breakpoint
CREATE INDEX `agents_org_idx` ON `agents` (`organization_id`);--> statement-breakpoint
CREATE TABLE `monitor_agents` (
	`agent_id` text NOT NULL,
	`monitor_id` text NOT NULL,
	PRIMARY KEY(`monitor_id`, `agent_id`),
	FOREIGN KEY (`agent_id`) REFERENCES `agents`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`monitor_id`) REFERENCES `monitors`(`id`) ON UPDATE no action ON DELETE cascade
);
