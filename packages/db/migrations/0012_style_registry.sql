-- Style candidates per entry and the site-wide class registry (docs/08 §2.3 steps 1-2).
CREATE TABLE `style_registry` (
	`candidate` text PRIMARY KEY NOT NULL,
	`first_seen` integer NOT NULL,
	`ref_count` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE `entries` ADD `style_candidates` text;
