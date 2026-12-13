-- Hand-written: one account per username, enforced by the database so concurrent adds cannot both pass.
CREATE UNIQUE INDEX IF NOT EXISTS `user_meta_login_unique` ON `user_meta` (`value`) WHERE `key` = 'user_login';
