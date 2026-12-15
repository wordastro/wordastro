-- Keep the original restricted .astro source so the panel code editor can reopen components.
ALTER TABLE `components` ADD COLUMN `source` text;
--> statement-breakpoint
ALTER TABLE `component_versions` ADD COLUMN `source` text;
