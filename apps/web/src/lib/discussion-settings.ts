// Settings → Discussion (docs/06 §11.4): field config and defaults.
// shortcut: stored for the comment/notification and Webmention phases; only
// `require_name_email` already has a consumer in the comment service.
import type { SettingDef } from "./settings-page"

const AVATAR_DEFAULTS = [
  ["mystery", "Mystery Person"],
  ["blank", "Blank"],
  ["gravatar", "Gravatar Logo"],
  ["identicon", "Identicon"],
  ["wavatar", "Wavatar"],
  ["monsterid", "MonsterID"],
  ["retro", "Retro"],
  ["initials", "Initials (Generated)"],
] as const

export const discussionFields: SettingDef[] = [
  {
    key: "default_pingback_flag",
    label: "Attempt to notify any blogs linked to from the post",
    type: "checkbox",
    default: false,
  },
  {
    key: "default_ping_status",
    label: "Allow link notifications from other blogs",
    type: "checkbox",
    default: true,
  },
  {
    key: "default_comment_status",
    label: "Allow people to submit comments on new posts",
    type: "checkbox",
    default: true,
  },
  {
    key: "require_name_email",
    label: "Comment author must fill out name and email",
    type: "checkbox",
    default: true,
  },
  {
    key: "comment_registration",
    label: "Users must be registered and logged in to comment",
    type: "checkbox",
    default: false,
  },
  {
    key: "close_comments_for_old_posts",
    label: "Automatically close comments on old posts",
    type: "checkbox",
    default: false,
  },
  {
    key: "close_comments_days_old",
    label: "Close comments when post is how many days old",
    type: "text",
    default: 14,
  },
  {
    key: "show_comments_cookies_opt_in",
    label: "Show comments cookies opt-in checkbox",
    type: "checkbox",
    default: true,
  },
  {
    key: "thread_comments",
    label: "Enable threaded (nested) comments",
    type: "checkbox",
    default: true,
  },
  {
    key: "thread_comments_depth",
    label: "Number of levels",
    type: "select",
    default: "5",
    options: Array.from({ length: 9 }, (_, index) => String(index + 2)).map((value) => ({
      value,
      label: value,
    })),
  },
  { key: "page_comments", label: "Break comments into pages", type: "checkbox", default: false },
  { key: "comments_per_page", label: "Top level comments per page", type: "text", default: 50 },
  {
    key: "default_comments_page",
    label: "Comments page to display by default",
    type: "select",
    default: "last",
    options: [
      { value: "last", label: "Last page" },
      { value: "first", label: "First page" },
    ],
  },
  {
    key: "comment_order",
    label: "Comments to display at the top of each page",
    type: "select",
    default: "older",
    options: [
      { value: "older", label: "Older" },
      { value: "newer", label: "Newer" },
    ],
  },
  {
    key: "comments_notify",
    label: "Email me whenever anyone posts a comment",
    type: "checkbox",
    default: true,
  },
  {
    key: "moderation_notify",
    label: "Email me whenever a comment is held for moderation",
    type: "checkbox",
    default: true,
  },
  {
    key: "comment_moderation",
    label: "Comment must be manually approved",
    type: "checkbox",
    default: false,
  },
  {
    key: "comment_previously_approved",
    label: "Comment author must have a previously approved comment",
    type: "checkbox",
    default: true,
  },
  {
    key: "comment_max_links",
    label: "Number of links before holding for moderation",
    type: "text",
    default: 2,
  },
  {
    key: "moderation_keys",
    label: "Comment Moderation",
    type: "textarea",
    default: "",
    description: "One word or phrase per line; matching comments wait for moderation.",
  },
  {
    key: "disallowed_keys",
    label: "Disallowed Comment Keys",
    type: "textarea",
    default: "",
    description: "One word or phrase per line; matching comments are marked as spam.",
  },
  { key: "show_avatars", label: "Show Avatars", type: "checkbox", default: true },
  {
    key: "avatar_rating",
    label: "Maximum Rating",
    type: "select",
    default: "G",
    options: [
      { value: "G", label: "G" },
      { value: "PG", label: "PG" },
      { value: "R", label: "R" },
      { value: "X", label: "X" },
    ],
  },
  {
    key: "avatar_default",
    label: "Default Avatar",
    type: "select",
    default: "mystery",
    options: AVATAR_DEFAULTS.map(([value, label]) => ({ value, label })),
  },
]
