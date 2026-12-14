// Settings → Writing (docs/06 §11.2): field config and defaults.
// shortcut: every field is stored for a later phase; no editor or ping consumer reads them yet.
import type { SettingDef } from "./settings-page"

const POST_FORMATS = [
  ["standard", "Standard"],
  ["aside", "Aside"],
  ["chat", "Chat"],
  ["gallery", "Gallery"],
  ["link", "Link"],
  ["image", "Image"],
  ["quote", "Quote"],
  ["status", "Status"],
  ["video", "Video"],
  ["audio", "Audio"],
] as const

export function writingFields(categories: { id: string; label: string }[]): SettingDef[] {
  return [
    {
      key: "default_category",
      label: "Default Post Category",
      type: "select",
      default: "",
      options: [
        { value: "", label: "Uncategorized" },
        ...categories.map((term) => ({ value: term.id, label: term.label })),
      ],
    },
    {
      key: "default_post_format",
      label: "Default Post Format",
      type: "select",
      default: "standard",
      options: POST_FORMATS.map(([value, label]) => ({ value, label })),
    },
    {
      key: "default_editor_mode",
      label: "Default Editor Mode",
      type: "select",
      default: "blocks",
      description: "The editor mode a new post starts in.",
      options: [
        { value: "blocks", label: "Blocks" },
        { value: "markdown", label: "Markdown" },
      ],
    },
    {
      key: "editor_mode_switch",
      label: "Allow users to switch editors",
      type: "checkbox",
      default: true,
      description: "Let each author change the editor mode for a post.",
    },
    {
      key: "ping_sites",
      label: "Update Services",
      type: "textarea",
      default: "",
      description: "One WebSub or IndexNow URL per line; used together with the SEO setting later.",
    },
  ]
}
