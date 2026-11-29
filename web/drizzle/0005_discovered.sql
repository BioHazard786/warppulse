ALTER TABLE `monitors` ADD `discovered_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `monitors_discovered_uidx` ON `monitors` (`organization_id`,`discovered_key`);