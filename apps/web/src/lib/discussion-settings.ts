// Settings → Discussion (docs/06 §11.4): field config and defaults.
// shortcut: stored for the comment/notification and Webmention phases; only
// `require_name_email` already has a consumer in the comment service.

import { msg } from "@wa/i18n"
import type { SettingDef } from "./settings-page"

const AVATAR_DEFAULTS = [
  ["mystery", msg("Mystery Person")],
  ["blank", msg("Blank")],
  ["gravatar", msg("Gravatar Logo")],
  ["identicon", msg("Identicon")],
  ["wavatar", msg("Wavatar")],
  ["monsterid", msg("MonsterID")],
  ["retro", msg("Retro")],
  ["initials", msg("Initials (Generated)")],
] as const

export const discussionFields: SettingDef[] = [
  {
    key: "default_pingback_flag",
    label: msg("Attempt to notify any blogs linked to from the post"),
    type: "checkbox",
    default: false,
  },
  {
    key: "default_ping_status",
    label: msg("Allow link notifications from other blogs"),
    type: "checkbox",
    default: true,
  },
  {
    key: "default_comment_status",
    label: msg("Allow people to submit comments on new posts"),
    type: "checkbox",
    default: true,
  },
  {
    key: "require_name_email",
    label: msg("Comment author must fill out name and email"),
    type: "checkbox",
    default: true,
  },
  {
    key: "comment_registration",
    label: msg("Users must be registered and logged in to comment"),
    type: "checkbox",
    default: false,
  },
  {
    key: "close_comments_for_old_posts",
    label: msg("Automatically close comments on old posts"),
    type: "checkbox",
    default: false,
  },
  {
    key: "close_comments_days_old",
    label: msg("Close comments when post is how many days old"),
    type: "text",
    default: 14,
  },
  {
    key: "show_comments_cookies_opt_in",
    label: msg("Show comments cookies opt-in checkbox"),
    type: "checkbox",
    default: true,
  },
  {
    key: "thread_comments",
    label: msg("Enable threaded (nested) comments"),
    type: "checkbox",
    default: true,
  },
  {
    key: "thread_comments_depth",
    label: msg("Number of levels"),
    type: "select",
    default: "5",
    options: Array.from({ length: 9 }, (_, index) => String(index + 2)).map((value) => ({
      value,
      label: value,
    })),
  },
  {
    key: "page_comments",
    label: msg("Break comments into pages"),
    type: "checkbox",
    default: false,
  },
  {
    key: "comments_per_page",
    label: msg("Top level comments per page"),
    type: "text",
    default: 50,
  },
  {
    key: "default_comments_page",
    label: msg("Comments page to display by default"),
    type: "select",
    default: "last",
    options: [
      { value: "last", label: msg("Last page") },
      { value: "first", label: msg("First page") },
    ],
  },
  {
    key: "comment_order",
    label: msg("Comments to display at the top of each page"),
    type: "select",
    default: "older",
    options: [
      { value: "older", label: msg("Older") },
      { value: "newer", label: msg("Newer") },
    ],
  },
  {
    key: "comments_notify",
    label: msg("Email me whenever anyone posts a comment"),
    type: "checkbox",
    default: true,
  },
  {
    key: "moderation_notify",
    label: msg("Email me whenever a comment is held for moderation"),
    type: "checkbox",
    default: true,
  },
  {
    key: "comment_moderation",
    label: msg("Comment must be manually approved"),
    type: "checkbox",
    default: false,
  },
  {
    key: "comment_previously_approved",
    label: msg("Comment author must have a previously approved comment"),
    type: "checkbox",
    default: true,
  },
  {
    key: "comment_max_links",
    label: msg("Number of links before holding for moderation"),
    type: "text",
    default: 2,
  },
  {
    key: "moderation_keys",
    label: msg("Comment Moderation"),
    type: "textarea",
    default: "",
    description: msg("One word or phrase per line; matching comments wait for moderation."),
  },
  {
    key: "disallowed_keys",
    label: msg("Disallowed Comment Keys"),
    type: "textarea",
    default: "",
    description: msg("One word or phrase per line; matching comments are marked as spam."),
  },
  { key: "show_avatars", label: msg("Show Avatars"), type: "checkbox", default: true },
  {
    key: "avatar_rating",
    label: msg("Maximum Rating"),
    type: "select",
    default: "G",
    options: [
      { value: "G", label: msg("G") },
      { value: "PG", label: msg("PG") },
      { value: "R", label: msg("R") },
      { value: "X", label: msg("X") },
    ],
  },
  {
    key: "avatar_default",
    label: msg("Default Avatar"),
    type: "select",
    default: "mystery",
    options: AVATAR_DEFAULTS.map(([value, label]) => ({ value, label })),
  },
]
