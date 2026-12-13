-- Hand-written migration for indexes the schema cannot express.
CREATE INDEX IF NOT EXISTS `entries_data_json_index` ON `entries` (`collection`, json_extract(`data`, '$.rank'));
--> statement-breakpoint
CREATE VIRTUAL TABLE IF NOT EXISTS `wa_fts_posts` USING fts5(`entry_id` UNINDEXED, `locale` UNINDEXED, `title`, `body`, `fields`);
