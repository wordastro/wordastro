-- Hand-written FTS5 search index shared by every collection (one table, not one per collection).
-- shortcut: `content` is stored as JSON text, so JSON keys are indexed together with the text
-- values for now; replace the body expression with service-side text extraction later.
CREATE VIRTUAL TABLE IF NOT EXISTS `wa_fts` USING fts5(
  `entry_id` UNINDEXED,
  `collection` UNINDEXED,
  `locale` UNINDEXED,
  `title`,
  `body`,
  tokenize = 'unicode61 remove_diacritics 2'
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `wa_fts_entries_ai` AFTER INSERT ON `entries` BEGIN
  INSERT INTO `wa_fts` (`entry_id`, `collection`, `locale`, `title`, `body`)
  VALUES (
    new.`id`,
    new.`collection`,
    new.`locale`,
    replace(replace(coalesce(new.`title`, ''), char(304), 'i'), char(305), 'i'),
    replace(
      replace(coalesce(new.`excerpt`, '') || ' ' || coalesce(new.`content`, ''), char(304), 'i'),
      char(305),
      'i'
    )
  );
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `wa_fts_entries_au` AFTER UPDATE ON `entries` BEGIN
  DELETE FROM `wa_fts` WHERE `entry_id` = old.`id`;
  INSERT INTO `wa_fts` (`entry_id`, `collection`, `locale`, `title`, `body`)
  VALUES (
    new.`id`,
    new.`collection`,
    new.`locale`,
    replace(replace(coalesce(new.`title`, ''), char(304), 'i'), char(305), 'i'),
    replace(
      replace(coalesce(new.`excerpt`, '') || ' ' || coalesce(new.`content`, ''), char(304), 'i'),
      char(305),
      'i'
    )
  );
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `wa_fts_entries_ad` AFTER DELETE ON `entries` BEGIN
  DELETE FROM `wa_fts` WHERE `entry_id` = old.`id`;
END;
--> statement-breakpoint
INSERT INTO `wa_fts` (`entry_id`, `collection`, `locale`, `title`, `body`)
SELECT
  `id`,
  `collection`,
  `locale`,
  replace(replace(coalesce(`title`, ''), char(304), 'i'), char(305), 'i'),
  replace(
    replace(coalesce(`excerpt`, '') || ' ' || coalesce(`content`, ''), char(304), 'i'),
    char(305),
    'i'
  )
FROM `entries`;
