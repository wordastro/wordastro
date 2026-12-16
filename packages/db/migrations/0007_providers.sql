-- Provider registry catalog and outbox flow columns on jobs (docs/10 provider.md §6, §10; docs/03 §11.2).
CREATE TABLE `providers` (
	`id` text PRIMARY KEY NOT NULL,
	`plugin_id` text NOT NULL,
	`contract` text NOT NULL,
	`major` integer NOT NULL,
	`kind` text DEFAULT 'builtin' NOT NULL,
	`endpoint` text,
	`secret_ref` text,
	`status` text DEFAULT 'active' NOT NULL,
	`conformance_at` text,
	`conformance_result` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `providers_plugin_contract_major_unique` ON `providers` (`plugin_id`,`contract`,`major`);
--> statement-breakpoint
ALTER TABLE `jobs` ADD COLUMN `idempotency_key` text;
--> statement-breakpoint
ALTER TABLE `jobs` ADD COLUMN `flow_id` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `jobs_idempotency_key_unique` ON `jobs` (`idempotency_key`) WHERE `idempotency_key` IS NOT NULL;
