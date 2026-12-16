-- Definition plugins: versioned JSON bodies and their generic record store (docs/10 provider.md §3.1, §11, §17; docs/03 §11.2).
CREATE TABLE `definitions` (
	`id` text PRIMARY KEY NOT NULL,
	`plugin_id` text NOT NULL,
	`version` integer NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`source` text DEFAULT 'user' NOT NULL,
	`created_by` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `definitions_plugin_version_unique` ON `definitions` (`plugin_id`,`version`);
--> statement-breakpoint
CREATE UNIQUE INDEX `definitions_active_unique` ON `definitions` (`plugin_id`) WHERE `status` = 'active';
--> statement-breakpoint
CREATE TABLE `definition_records` (
	`id` text PRIMARY KEY NOT NULL,
	`plugin_id` text NOT NULL,
	`collection` text NOT NULL,
	`data` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `definition_records_plugin_collection_idx` ON `definition_records` (`plugin_id`,`collection`,`created_at`);
