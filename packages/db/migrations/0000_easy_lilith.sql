CREATE TABLE `ai_conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text,
	`user_id` text,
	`data` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_conversations_user_idx` ON `ai_conversations` (`user_id`);--> statement-breakpoint
CREATE TABLE `ai_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`role` text NOT NULL,
	`content` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `ai_conversations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ai_messages_conversation_idx` ON `ai_messages` (`conversation_id`);--> statement-breakpoint
CREATE TABLE `ai_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text,
	`kind` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`input` text,
	`output` text,
	`model` text,
	`usage` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `ai_conversations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ai_runs_status_idx` ON `ai_runs` (`status`);--> statement-breakpoint
CREATE TABLE `mcp_activity` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`client_id` text,
	`method` text NOT NULL,
	`tool` text,
	`status` text DEFAULT 'ok' NOT NULL,
	`meta` text,
	`at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `mcp_activity_at_idx` ON `mcp_activity` (`at`);--> statement-breakpoint
CREATE TABLE `oauth_clients` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`secret_hash` text,
	`redirect_uris` text,
	`scopes` text,
	`created_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `oauth_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`client_id` text NOT NULL,
	`user_id` text,
	`scope` text,
	`token_hash` text,
	`expires_at` text,
	`revoked_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`client_id`) REFERENCES `oauth_clients`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `oauth_grants_client_idx` ON `oauth_grants` (`client_id`);--> statement-breakpoint
CREATE TABLE `bylines` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`display_name` text NOT NULL,
	`bio` text,
	`website_url` text,
	`avatar_media_id` text,
	`user_id` text,
	`is_guest` integer DEFAULT false NOT NULL,
	`locale` text DEFAULT 'en' NOT NULL,
	`translation_group` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`avatar_media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bylines_slug_unique` ON `bylines` (`slug`);--> statement-breakpoint
CREATE TABLE `entry_bylines` (
	`entry_group` text NOT NULL,
	`byline_id` text NOT NULL,
	`role_label` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`entry_group`, `byline_id`),
	FOREIGN KEY (`byline_id`) REFERENCES `bylines`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `entry_bylines_group_idx` ON `entry_bylines` (`entry_group`);--> statement-breakpoint
CREATE TABLE `invites` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`role` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` text NOT NULL,
	`invited_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invites_token_hash_unique` ON `invites` (`token_hash`);--> statement-breakpoint
CREATE TABLE `roles` (
	`name` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`level` integer DEFAULT 10 NOT NULL,
	`capabilities` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `user_meta` (
	`user_id` text NOT NULL,
	`key` text NOT NULL,
	`value` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `key`)
);
--> statement-breakpoint
CREATE TABLE `comments` (
	`id` text PRIMARY KEY NOT NULL,
	`entry_id` text NOT NULL,
	`parent_id` text,
	`user_id` text,
	`author_name` text,
	`author_email` text,
	`author_url` text,
	`author_ip_hash` text,
	`user_agent` text,
	`content` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`type` text DEFAULT 'comment' NOT NULL,
	`karma` integer DEFAULT 0 NOT NULL,
	`meta` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`entry_id`) REFERENCES `entries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_id`) REFERENCES `comments`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `comments_entry_status_idx` ON `comments` (`entry_id`,`status`);--> statement-breakpoint
CREATE INDEX `comments_parent_idx` ON `comments` (`parent_id`);--> statement-breakpoint
CREATE TABLE `collections` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`label` text NOT NULL,
	`label_singular` text NOT NULL,
	`description` text,
	`icon` text,
	`supports` text NOT NULL,
	`hierarchical` integer DEFAULT false NOT NULL,
	`routable` integer DEFAULT true NOT NULL,
	`url_pattern` text,
	`has_archive` text,
	`hidden` integer DEFAULT false NOT NULL,
	`group` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`comments_enabled` integer DEFAULT false NOT NULL,
	`edit_locking` integer DEFAULT true NOT NULL,
	`title_field` text,
	`date_field` text,
	`admin_config` text,
	`active` integer DEFAULT true NOT NULL,
	`show_in_rest` integer DEFAULT true NOT NULL,
	`rest_base` text,
	`delete_with_user` integer DEFAULT false NOT NULL,
	`labels` text,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `collections_slug_unique` ON `collections` (`slug`);--> statement-breakpoint
CREATE TABLE `fields` (
	`id` text PRIMARY KEY NOT NULL,
	`collection_id` text,
	`owner` text,
	`group_id` text,
	`slug` text NOT NULL,
	`label` text NOT NULL,
	`instructions` text,
	`type` text NOT NULL,
	`required` integer DEFAULT false NOT NULL,
	`unique` integer DEFAULT false NOT NULL,
	`default_value` text,
	`validation` text,
	`widget` text,
	`options` text,
	`conditional` text,
	`searchable` integer DEFAULT false NOT NULL,
	`indexed` integer DEFAULT false NOT NULL,
	`translatable` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`wrapper` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`collection_id`) REFERENCES `collections`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `fields_collection_idx` ON `fields` (`collection_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `fields_collection_slug_unique` ON `fields` (`collection_id`,`slug`);--> statement-breakpoint
CREATE TABLE `cache_tags` (
	`tag` text NOT NULL,
	`url_key` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`tag`, `url_key`)
);
--> statement-breakpoint
CREATE INDEX `cache_tags_url_idx` ON `cache_tags` (`url_key`);--> statement-breakpoint
CREATE TABLE `email_events` (
	`id` text PRIMARY KEY NOT NULL,
	`email_log_id` text NOT NULL,
	`kind` text NOT NULL,
	`url` text,
	`meta` text,
	`at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`email_log_id`) REFERENCES `email_log`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `email_events_log_idx` ON `email_events` (`email_log_id`);--> statement-breakpoint
CREATE TABLE `email_log` (
	`id` text PRIMARY KEY NOT NULL,
	`to_address` text NOT NULL,
	`subject` text,
	`status` text DEFAULT 'queued' NOT NULL,
	`error` text,
	`sent_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `email_log_sent_idx` ON `email_log` (`sent_at`);--> statement-breakpoint
CREATE TABLE `field_groups` (
	`key` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`location` text,
	`fields` text,
	`settings` text,
	`local_json_hash` text,
	`menu_order` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'publish' NOT NULL,
	`source` text DEFAULT 'db' NOT NULL,
	`modified` integer DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `field_groups_status_idx` ON `field_groups` (`status`);--> statement-breakpoint
CREATE TABLE `form_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`form_id` text NOT NULL,
	`data` text,
	`meta` text,
	`mail_status` text DEFAULT 'pending' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `form_entries_form_idx` ON `form_entries` (`form_id`);--> statement-breakpoint
CREATE TABLE `security_findings` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`severity` text DEFAULT 'low' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`data` text,
	`detected_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `security_findings_status_idx` ON `security_findings` (`status`);--> statement-breakpoint
CREATE TABLE `security_lockouts` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`kind` text DEFAULT 'ip' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`locked_until` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `security_lockouts_key_unique` ON `security_lockouts` (`key`);--> statement-breakpoint
CREATE TABLE `seo_links` (
	`id` text PRIMARY KEY NOT NULL,
	`from_entry_id` text NOT NULL,
	`to_entry_id` text,
	`to_url` text,
	`kind` text DEFAULT 'internal' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`from_entry_id`) REFERENCES `entries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`to_entry_id`) REFERENCES `entries`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `seo_links_from_idx` ON `seo_links` (`from_entry_id`);--> statement-breakpoint
CREATE INDEX `seo_links_to_idx` ON `seo_links` (`to_entry_id`);--> statement-breakpoint
CREATE TABLE `smtp_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`host` text,
	`port` integer,
	`secure` integer DEFAULT true NOT NULL,
	`username` text,
	`secret` text,
	`from_address` text,
	`active` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `smtp_connections_name_unique` ON `smtp_connections` (`name`);--> statement-breakpoint
CREATE TABLE `translations` (
	`group` text NOT NULL,
	`name` text NOT NULL,
	`source` text,
	`locale` text NOT NULL,
	`value` text NOT NULL,
	`context` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`group`, `name`, `locale`)
);
--> statement-breakpoint
CREATE TABLE `entries` (
	`id` text PRIMARY KEY NOT NULL,
	`collection` text NOT NULL,
	`slug` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`title` text,
	`excerpt` text,
	`content` text,
	`content_format` text DEFAULT 'blocks' NOT NULL,
	`data` text,
	`author_id` text,
	`primary_byline_id` text,
	`parent_id` text,
	`menu_order` integer DEFAULT 0 NOT NULL,
	`template` text,
	`post_format` text DEFAULT 'standard' NOT NULL,
	`featured_media_id` text,
	`password` text,
	`comment_status` text DEFAULT 'open' NOT NULL,
	`sticky` integer DEFAULT false NOT NULL,
	`locale` text DEFAULT 'en' NOT NULL,
	`translation_group` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`live_revision_id` text,
	`draft_revision_id` text,
	`published_at` text,
	`scheduled_at` text,
	`deleted_at` text,
	`word_count` integer DEFAULT 0 NOT NULL,
	`reading_time` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`collection`) REFERENCES `collections`(`slug`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`primary_byline_id`) REFERENCES `bylines`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`parent_id`) REFERENCES `entries`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`featured_media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`live_revision_id`) REFERENCES `revisions`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`draft_revision_id`) REFERENCES `revisions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `entries_collection_slug_locale_unique` ON `entries` (`collection`,`slug`,`locale`);--> statement-breakpoint
CREATE INDEX `entries_collection_status_published_idx` ON `entries` (`collection`,`status`,`published_at`);--> statement-breakpoint
CREATE INDEX `entries_translation_group_idx` ON `entries` (`translation_group`);--> statement-breakpoint
CREATE INDEX `entries_parent_menu_order_idx` ON `entries` (`parent_id`,`menu_order`);--> statement-breakpoint
CREATE INDEX `entries_author_idx` ON `entries` (`author_id`);--> statement-breakpoint
CREATE INDEX `entries_deleted_at_idx` ON `entries` (`deleted_at`);--> statement-breakpoint
CREATE TABLE `revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`entry_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text,
	`excerpt` text,
	`content` text,
	`data` text,
	`meta` text,
	`author_id` text,
	`note` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`entry_id`) REFERENCES `entries`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `revisions_entry_created_idx` ON `revisions` (`entry_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `font_faces` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`weight` integer DEFAULT 400 NOT NULL,
	`style` text DEFAULT 'normal' NOT NULL,
	`src_media_id` text,
	`unicode_range` text,
	`display` text DEFAULT 'swap' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `font_families`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`src_media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `font_faces_family_idx` ON `font_faces` (`family_id`);--> statement-breakpoint
CREATE TABLE `font_families` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`provider` text DEFAULT 'local' NOT NULL,
	`settings` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `font_families_slug_unique` ON `font_families` (`slug`);--> statement-breakpoint
CREATE TABLE `media` (
	`id` text PRIMARY KEY NOT NULL,
	`folder_id` text,
	`storage_key` text NOT NULL,
	`filename` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer DEFAULT 0 NOT NULL,
	`width` integer,
	`height` integer,
	`duration` integer,
	`title` text,
	`alt` text,
	`caption` text,
	`description` text,
	`focal_x` real,
	`focal_y` real,
	`placeholder` text,
	`content_hash` text,
	`provider` text DEFAULT 'local' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`author_id` text,
	`variants` text,
	`meta` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`folder_id`) REFERENCES `media_folders`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `media_storage_key_unique` ON `media` (`storage_key`);--> statement-breakpoint
CREATE INDEX `media_folder_idx` ON `media` (`folder_id`);--> statement-breakpoint
CREATE TABLE `media_folders` (
	`id` text PRIMARY KEY NOT NULL,
	`parent_id` text,
	`name` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`parent_id`) REFERENCES `media_folders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `media_usage` (
	`media_id` text NOT NULL,
	`source_kind` text NOT NULL,
	`source_id` text NOT NULL,
	`field_path` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `media_usage_source_idx` ON `media_usage` (`source_kind`,`source_id`);--> statement-breakpoint
CREATE INDEX `media_usage_media_idx` ON `media_usage` (`media_id`);--> statement-breakpoint
CREATE TABLE `block_types` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`label` text NOT NULL,
	`category` text,
	`icon` text,
	`description` text,
	`current_version` integer DEFAULT 1 NOT NULL,
	`versions` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `block_types_slug_unique` ON `block_types` (`slug`);--> statement-breakpoint
CREATE TABLE `menu_items` (
	`id` text PRIMARY KEY NOT NULL,
	`menu_id` text NOT NULL,
	`parent_id` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`kind` text DEFAULT 'custom' NOT NULL,
	`label` text NOT NULL,
	`url` text,
	`ref_group` text,
	`collection` text,
	`taxonomy` text,
	`target` text,
	`title_attr` text,
	`css_classes` text,
	`rel` text,
	`description` text,
	`data` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`menu_id`) REFERENCES `menus`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_id`) REFERENCES `menu_items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `menu_items_menu_sort_idx` ON `menu_items` (`menu_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `menu_locations` (
	`location` text NOT NULL,
	`menu_id` text,
	`locale` text DEFAULT 'en' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`location`, `locale`),
	FOREIGN KEY (`menu_id`) REFERENCES `menus`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `menus` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`label` text NOT NULL,
	`locale` text DEFAULT 'en' NOT NULL,
	`translation_group` text NOT NULL,
	`data` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `menus_name_unique` ON `menus` (`name`);--> statement-breakpoint
CREATE TABLE `patterns` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`keywords` text,
	`categories` text,
	`content` text,
	`synced` integer DEFAULT false NOT NULL,
	`source` text DEFAULT 'user' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `patterns_slug_unique` ON `patterns` (`slug`);--> statement-breakpoint
CREATE TABLE `theme_template_parts` (
	`id` text PRIMARY KEY NOT NULL,
	`theme` text NOT NULL,
	`slug` text NOT NULL,
	`area` text DEFAULT 'custom' NOT NULL,
	`title` text NOT NULL,
	`content` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`source` text DEFAULT 'theme' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`modified` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `theme_template_parts_theme_slug_unique` ON `theme_template_parts` (`theme`,`slug`);--> statement-breakpoint
CREATE TABLE `theme_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`theme` text NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`content` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`source` text DEFAULT 'theme' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`modified` text,
	`modified_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `theme_templates_theme_slug_unique` ON `theme_templates` (`theme`,`slug`);--> statement-breakpoint
CREATE TABLE `widget_areas` (
	`name` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`description` text,
	`theme` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `widget_areas_theme_idx` ON `widget_areas` (`theme`);--> statement-breakpoint
CREATE TABLE `widgets` (
	`id` text PRIMARY KEY NOT NULL,
	`area` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`kind` text DEFAULT 'blocks' NOT NULL,
	`title` text,
	`content` text,
	`menu_name` text,
	`component_id` text,
	`props` text,
	`updated_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`area`) REFERENCES `widget_areas`(`name`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `widgets_area_sort_idx` ON `widgets` (`area`,`sort_order`);--> statement-breakpoint
CREATE TABLE `options` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text,
	`autoload` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `plugin_storage` (
	`plugin_id` text NOT NULL,
	`collection` text NOT NULL,
	`id` text NOT NULL,
	`data` text,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`plugin_id`, `collection`, `id`),
	FOREIGN KEY (`plugin_id`) REFERENCES `plugins`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `plugins` (
	`id` text PRIMARY KEY NOT NULL,
	`version` text NOT NULL,
	`format` text DEFAULT 'native' NOT NULL,
	`source` text DEFAULT 'config' NOT NULL,
	`status` text DEFAULT 'inactive' NOT NULL,
	`granted_capabilities` text,
	`allowed_hosts` text,
	`bundle_key` text,
	`checksum` text,
	`publisher_did` text,
	`installed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `privacy_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`token_hash` text,
	`completed_at` text,
	`file_key` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `privacy_requests_status_idx` ON `privacy_requests` (`status`);--> statement-breakpoint
CREATE TABLE `trusted_keys` (
	`id` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`public_key` text NOT NULL,
	`kind` text DEFAULT 'ed25519' NOT NULL,
	`added_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `relation_links` (
	`relation_id` text NOT NULL,
	`parent_group` text NOT NULL,
	`child_group` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`relation_id`, `parent_group`, `child_group`),
	FOREIGN KEY (`relation_id`) REFERENCES `relations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `relation_links_parent_idx` ON `relation_links` (`parent_group`);--> statement-breakpoint
CREATE INDEX `relation_links_child_idx` ON `relation_links` (`child_group`);--> statement-breakpoint
CREATE TABLE `relations` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`parent_collection` text NOT NULL,
	`child_collection` text NOT NULL,
	`parent_label` text NOT NULL,
	`parent_label_singular` text NOT NULL,
	`child_label` text NOT NULL,
	`child_label_singular` text NOT NULL,
	`max_children_per_parent` integer,
	`max_parents_per_child` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `relations_slug_unique` ON `relations` (`slug`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text,
	`action` text NOT NULL,
	`object_kind` text,
	`object_id` text,
	`ip_hash` text,
	`meta` text,
	`at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_log_object_idx` ON `audit_log` (`object_kind`,`object_id`);--> statement-breakpoint
CREATE TABLE `jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`hook` text NOT NULL,
	`args` text,
	`group` text DEFAULT 'default' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`scheduled_at` text NOT NULL,
	`recurrence` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`claimed_by` text,
	`claimed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `jobs_status_scheduled_idx` ON `jobs` (`status`,`scheduled_at`);--> statement-breakpoint
CREATE TABLE `not_found_log` (
	`id` text PRIMARY KEY NOT NULL,
	`path` text NOT NULL,
	`referrer` text,
	`user_agent` text,
	`hits` integer DEFAULT 1 NOT NULL,
	`last_seen` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `not_found_log_path_unique` ON `not_found_log` (`path`);--> statement-breakpoint
CREATE TABLE `redirects` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`target` text,
	`match` text DEFAULT 'exact' NOT NULL,
	`code` integer DEFAULT 301 NOT NULL,
	`category` text,
	`enabled` integer DEFAULT true NOT NULL,
	`hits` integer DEFAULT 0 NOT NULL,
	`last_hit_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `redirects_source_match_unique` ON `redirects` (`source`,`match`);--> statement-breakpoint
CREATE TABLE `entry_terms` (
	`entry_group` text NOT NULL,
	`term_group` text NOT NULL,
	`taxonomy` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`entry_group`, `term_group`, `taxonomy`),
	FOREIGN KEY (`taxonomy`) REFERENCES `taxonomies`(`name`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `entry_terms_entry_idx` ON `entry_terms` (`entry_group`);--> statement-breakpoint
CREATE INDEX `entry_terms_term_idx` ON `entry_terms` (`term_group`);--> statement-breakpoint
CREATE TABLE `taxonomies` (
	`name` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`label_singular` text NOT NULL,
	`description` text,
	`hierarchical` integer DEFAULT false NOT NULL,
	`collections` text NOT NULL,
	`public` integer DEFAULT true NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`show_ui` integer DEFAULT true NOT NULL,
	`show_in_menu` integer DEFAULT true NOT NULL,
	`show_in_rest` integer DEFAULT true NOT NULL,
	`rest_base` text,
	`show_tagcloud` integer DEFAULT false NOT NULL,
	`show_in_quick_edit` integer DEFAULT true NOT NULL,
	`show_admin_column` integer DEFAULT false NOT NULL,
	`rewrite_slug` text,
	`labels` text,
	`locale` text DEFAULT 'en' NOT NULL,
	`translation_group` text,
	`source` text DEFAULT 'core' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `terms` (
	`id` text PRIMARY KEY NOT NULL,
	`taxonomy` text NOT NULL,
	`slug` text NOT NULL,
	`label` text NOT NULL,
	`description` text,
	`parent_id` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`locale` text DEFAULT 'en' NOT NULL,
	`translation_group` text NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`data` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`taxonomy`) REFERENCES `taxonomies`(`name`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parent_id`) REFERENCES `terms`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `terms_taxonomy_slug_locale_unique` ON `terms` (`taxonomy`,`slug`,`locale`);--> statement-breakpoint
CREATE INDEX `terms_translation_group_idx` ON `terms` (`translation_group`);--> statement-breakpoint
CREATE INDEX `terms_parent_idx` ON `terms` (`parent_id`);--> statement-breakpoint
CREATE TABLE `edit_locks` (
	`entry_id` text NOT NULL,
	`locale` text NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`entry_id`, `locale`)
);
--> statement-breakpoint
CREATE TABLE `theme_document_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`document_kind` text NOT NULL,
	`document_id` text NOT NULL,
	`kind` text NOT NULL,
	`content` text,
	`author_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
