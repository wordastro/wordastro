-- Changeset Inbox for definition and provider selection proposals (docs/10 provider.md §11, §16; docs/03 §11.2).
CREATE TABLE `changesets` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`target` text NOT NULL,
	`diff` text,
	`capabilities` text,
	`allowed_hosts` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`source` text DEFAULT 'user' NOT NULL,
	`author_id` text,
	`decided_by` text,
	`decided_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `changesets_status_created_idx` ON `changesets` (`status`,`created_at`);
