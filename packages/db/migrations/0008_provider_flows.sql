-- Multi-step provider flows and timed holds (docs/10 provider.md §10; docs/03 §11.2).
CREATE TABLE `provider_flows` (
	`id` text PRIMARY KEY NOT NULL,
	`flow` text NOT NULL,
	`trigger_event` text NOT NULL,
	`step` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'running' NOT NULL,
	`data` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `provider_holds` (
	`id` text PRIMARY KEY NOT NULL,
	`contract` text NOT NULL,
	`resource_key` text NOT NULL,
	`starts_at` text NOT NULL,
	`ends_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`ref` text NOT NULL,
	`flow_id` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `provider_holds_resource_expires_idx` ON `provider_holds` (`contract`,`resource_key`,`expires_at`);
