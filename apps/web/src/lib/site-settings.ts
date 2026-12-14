// Settings → Site (docs/06 §11.10): theme-facing site settings.
// shortcut: values are stored for `getSiteSettings()` consumers; the theme and SEO
// plugin read them in later phases, and media pickers replace the URL fields then.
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
    label: "Logo",
    type: "text",
    default: "",
    description: "Media URL or attachment ID.",
  },
  {
    key: "logo_dark",
    label: "Dark Logo",
    type: "text",
    default: "",
    description: "Media URL or attachment ID.",
  },
  {
    key: "favicon",
    label: "Favicon",
    type: "text",
    default: "",
    description: "Media URL or attachment ID.",
  },
  {
    key: "site_icon",
    label: "Site Icon",
    type: "text",
    default: "",
    description: "Square image, 512 pixels; used by PWA and app icons.",
  },
  ...SOCIAL.map(([key, label]) => ({
    key: `social_${key}`,
    label: `${label} profile URL`,
    type: "text" as const,
    default: "",
  })),
  {
    key: "og_default_image",
    label: "Default social image",
    type: "text",
    default: "",
    description: "Used as the Open Graph image when an entry has none.",
  },
  { key: "title_separator", label: "Title separator", type: "text", default: "|" },
]
