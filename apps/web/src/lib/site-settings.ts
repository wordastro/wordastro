// Settings → Site (docs/06 §11.10): theme-facing site settings.
// shortcut: values are stored for `getSiteSettings()` consumers; the theme and SEO
// plugin read them in later phases, and media pickers replace the URL fields then.

import { msg } from "@wa/i18n"
import type { SettingDef } from "./settings-page"

const SOCIAL = [
  ["x", "X"],
  ["facebook", "Facebook"],
  ["instagram", "Instagram"],
  ["linkedin", "LinkedIn"],
  ["youtube", "YouTube"],
  ["github", "GitHub"],
  ["bluesky", "Bluesky"],
  ["mastodon", "Mastodon"],
  ["tiktok", "TikTok"],
] as const

export const siteFields: SettingDef[] = [
  {
    key: "logo",
    label: msg("Logo"),
    type: "text",
    default: "",
    description: msg("Media URL or attachment ID."),
  },
  {
    key: "logo_dark",
    label: msg("Dark Logo"),
    type: "text",
    default: "",
    description: msg("Media URL or attachment ID."),
  },
  {
    key: "favicon",
    label: msg("Favicon"),
    type: "text",
    default: "",
    description: msg("Media URL or attachment ID."),
  },
  {
    key: "site_icon",
    label: msg("Site Icon"),
    type: "text",
    default: "",
    description: msg("Square image, 512 pixels; used by PWA and app icons."),
  },
  ...SOCIAL.map(([key, label]) => ({
    key: `social_${key}`,
    label: `${label} profile URL`,
    type: "text" as const,
    default: "",
  })),
  {
    key: "og_default_image",
    label: msg("Default social image"),
    type: "text",
    default: "",
    description: msg("Used as the Open Graph image when an entry has none."),
  },
  { key: "title_separator", label: msg("Title separator"), type: "text", default: "|" },
]
