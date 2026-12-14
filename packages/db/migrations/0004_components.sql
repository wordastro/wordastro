-- Versioned template components (docs/21 §10) and their browser assets.
CREATE TABLE `components` (
	`name` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`description` text,
	`version` integer DEFAULT 1 NOT NULL,
	`hash` text NOT NULL,
	`document` text NOT NULL,
	`source_hash` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `component_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`component_name` text NOT NULL,
	`version` integer NOT NULL,
	`hash` text NOT NULL,
	`document` text NOT NULL,
	`source_hash` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`component_name`) REFERENCES `components`(`name`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `component_versions_name_version_unique` ON `component_versions` (`component_name`,`version`);
--> statement-breakpoint
CREATE INDEX `component_versions_name_hash_idx` ON `component_versions` (`component_name`,`hash`);
--> statement-breakpoint
CREATE TABLE `component_assets` (
	`id` text PRIMARY KEY NOT NULL,
	`component_name` text NOT NULL,
	`version` integer NOT NULL,
	`path` text NOT NULL,
	`content_type` text NOT NULL,
	`content` text NOT NULL,
	`size` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`component_name`) REFERENCES `components`(`name`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `component_assets_name_version_path_unique` ON `component_assets` (`component_name`,`version`,`path`);
