// Settings → Writing (docs/06 §11.2): field config and defaults.
// shortcut: every field is stored for a later phase; no editor or ping consumer reads them yet.

import { msg } from "@wa/i18n"
import type { SettingDef } from "./settings-page"

const POST_FORMATS = [
  ["standard", msg("Standard")],
  ["aside", msg("Aside")],
  ["chat", msg("Chat")],
  ["gallery", msg("Gallery")],
  ["link", msg("Link")],
  ["image", msg("Image")],
  ["quote", msg("Quote")],
  ["status", msg("Status")],
  ["video", msg("Video")],
  ["audio", msg("Audio")],
] as const

export function writingFields(categories: { id: string; label: string }[]): SettingDef[] {
  return [
    {
      key: "default_category",
      label: msg("Default Post Category"),
      type: "select",
      default: "",
      options: [
        { value: "", label: msg("Uncategorized") },
        ...categories.map((term) => ({ value: term.id, label: term.label })),
      ],
    },
    {
      key: "default_post_format",
      label: msg("Default Post Format"),
      type: "select",
      default: "standard",
      options: POST_FORMATS.map(([value, label]) => ({ value, label })),
    },
    {
      key: "default_editor_mode",
      label: msg("Default Editor Mode"),
      type: "select",
      default: "blocks",
      description: msg("The editor mode a new post starts in."),
      options: [
        { value: "blocks", label: msg("Blocks") },
        { value: "markdown", label: msg("Markdown") },
      ],
    },
    {
      key: "editor_mode_switch",
      label: msg("Allow users to switch editors"),
      type: "checkbox",
      default: true,
      description: msg("Let each author change the editor mode for a post."),
    },
    {
      key: "ping_sites",
      label: msg("Update Services"),
      type: "textarea",
      default: "",
      description: msg(
        "One WebSub or IndexNow URL per line; used together with the SEO setting later.",
      ),
    },
  ]
}
