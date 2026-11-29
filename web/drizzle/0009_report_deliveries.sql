CREATE TABLE `report_deliveries` (
	`month` text NOT NULL,
	`organization_id` text NOT NULL,
	`sent_at` integer NOT NULL,
	PRIMARY KEY(`organization_id`, `month`),
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
