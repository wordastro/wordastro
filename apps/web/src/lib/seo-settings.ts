// Settings → SEO (docs/11 seo §4-§7): search appearance defaults, verification codes and the
// virtual robots.txt. Values live in `site:*` options so the site endpoints and head renderer
// read the same source.
import { msg } from "@wa/i18n"
import type { SettingDef } from "./settings-page"

const SEPARATORS = ["-", "–", "—", ":", "·", "•", "*", "⋆", "|", "~", "«", "»", "<", ">"]

export const seoFields: SettingDef[] = [
  {
    key: "title_separator",
    label: msg("Title separator"),
    type: "select",
    default: "|",
    options: SEPARATORS.map((value) => ({ value, label: value })),
    description: msg("Used between the entry title and the site title."),
  },
  {
    key: "seo_home_title",
    label: msg("Homepage SEO title"),
    type: "text",
    default: "",
    description: msg("Variables: %sitename%, %sep%, %currentyear%."),
  },
  {
    key: "seo_home_description",
    label: msg("Homepage meta description"),
    type: "text",
    default: "",
    description: msg("Falls back to the site tagline."),
  },
  {
    key: "og_default_image",
    label: msg("Default social image"),
    type: "text",
    default: "",
    description: msg("Media URL used as the Open Graph image when an entry has none."),
  },
  {
    key: "seo_twitter_card",
    label: msg("X card type"),
    type: "select",
    default: "summary_large_image",
    options: [
      { value: "summary_large_image", label: msg("Summary with large image") },
      { value: "summary", label: msg("Summary") },
    ],
  },
  {
    key: "seo_og",
    label: msg("Open Graph meta tags"),
    type: "checkbox",
    default: true,
  },
  {
    key: "seo_twitter",
    label: msg("X card meta tags"),
    type: "checkbox",
    default: true,
  },
  {
    key: "seo_google_verify",
    label: msg("Google verification code"),
    type: "text",
    default: "",
  },
  {
    key: "seo_bing_verify",
    label: msg("Bing verification code"),
    type: "text",
    default: "",
  },
  {
    key: "robots_txt",
    label: msg("Custom robots.txt"),
    type: "textarea",
    default: "",
    description: msg(
      "Leave empty to use the generated policy. The sitemap line is added when missing.",
    ),
  },
]
