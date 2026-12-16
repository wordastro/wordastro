-- Stamp the signed-in site user on definition records (docs/10 provider.md §3.1).
ALTER TABLE `definition_records` ADD COLUMN `user_id` text;
