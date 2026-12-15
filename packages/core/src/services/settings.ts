import { z } from "zod"
import { msg } from "../msg.ts"
import { blockStylesSchema, themeTokensSchema } from "./theme-tokens.ts"

// Site settings (docs/06 §11): one zod rule per known `site:*` key. The same
// schema validates the options route and the admin forms, so no page can store a
// value the API would reject. Unknown keys are rejected on purpose.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const LOCALE = /^[a-z]{2,3}(?:[-_][A-Za-z]{2,4})?$/
const CSP_SOURCE =
  /^(?:'(?:self|none|unsafe-inline|unsafe-eval|strict-dynamic|report-sample)'|\*|https?:|data:|blob:|(?:https?:\/\/)?(?:\*\.)?[a-z0-9.-]+(?::\d+)?(?:\/\S*)?)$/i

export const DATE_FORMATS = ["F j, Y", "Y-m-d", "m/d/Y", "d/m/Y", "custom"] as const
export const TIME_FORMATS = ["g:i a", "g:i A", "H:i", "custom"] as const
export const LOCALES = [
  "en",
  "tr",
  "de",
  "fr",
  "es",
  "it",
  "pt",
  "nl",
  "pl",
  "ru",
  "ar",
  "ja",
  "ko",
  "zh-CN",
  "hi",
] as const

const bool = z.boolean()
const text = (max: number) => z.string().max(max)
const integer = (min: number, max: number) => z.coerce.number().int().min(min).max(max)
const oneOf = <T extends readonly string[]>(values: T) =>
  z.enum(values as unknown as [string, ...string[]])

function timeZones(): string[] {
  const zones =
    typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []
  return zones.includes("UTC") ? zones : ["UTC", ...zones]
}

function validStructure(value: string): boolean {
  if (value === "") return true
  if (!value.startsWith("/")) return false
  return [...value.matchAll(/%([a-z_]+)%/g)].every((match) =>
    [
      "year",
      "monthnum",
      "day",
      "hour",
      "minute",
      "second",
      "post_id",
      "postname",
      "category",
      "author",
    ].includes(match[1] ?? ""),
  )
}

function cspSources() {
  return z
    .string()
    .max(4000)
    .superRefine((value, ctx) => {
      for (const raw of value.split("\n")) {
        const source = raw.trim()
        if (source && !CSP_SOURCE.test(source)) {
          ctx.addIssue({ code: "custom", message: `Invalid CSP source: ${source}` })
        }
      }
    })
}

/** Rules for every core `site:*` option; forms and API share them. */
const SITE_SETTINGS: Record<string, z.ZodType> = {
  // General
  "site:blogname": text(200),
  "site:blogdescription": text(500),
  "site:admin_email": z.union([text(320).regex(EMAIL), z.literal("")]),
  "site:timezone_string": z
    .string()
    .refine((value) => timeZones().includes(value), msg("Choose a timezone.")),
  "site:date_format": oneOf(DATE_FORMATS),
  "site:date_format_custom": text(100),
  "site:time_format": oneOf(TIME_FORMATS),
  "site:time_format_custom": text(100),
  "site:start_of_week": integer(0, 6),
  "site:locale": z.string().regex(LOCALE),
  // Writing
  "site:default_category": text(64),
  "site:default_post_format": oneOf([
    "standard",
    "aside",
    "chat",
    "gallery",
    "link",
    "image",
    "quote",
    "status",
    "video",
    "audio",
  ]),
  "site:default_editor_mode": oneOf(["blocks", "markdown"]),
  "site:editor_mode_switch": bool,
  "site:ping_sites": text(10_000),
  // Reading
  "site:show_on_front": oneOf(["posts", "page"]),
  "site:page_on_front": text(64),
  "site:page_for_posts": text(64),
  "site:posts_per_page": integer(1, 100),
  "site:posts_per_rss": integer(1, 100),
  "site:rss_use_excerpt": oneOf(["full", "excerpt"]),
  "site:blog_public": bool,
  // Discussion
  "site:default_pingback_flag": bool,
  "site:default_ping_status": bool,
  "site:default_comment_status": bool,
  "site:require_name_email": bool,
  "site:comment_registration": bool,
  "site:close_comments_for_old_posts": bool,
  "site:close_comments_days_old": integer(0, 3650),
  "site:show_comments_cookies_opt_in": bool,
  "site:thread_comments": bool,
  "site:thread_comments_depth": integer(2, 10),
  "site:page_comments": bool,
  "site:comments_per_page": integer(1, 100),
  "site:default_comments_page": oneOf(["last", "first"]),
  "site:comment_order": oneOf(["older", "newer"]),
  "site:comments_notify": bool,
  "site:moderation_notify": bool,
  "site:comment_moderation": bool,
  "site:comment_previously_approved": bool,
  "site:comment_max_links": integer(0, 1000),
  "site:moderation_keys": text(10_000),
  "site:disallowed_keys": text(10_000),
  "site:show_avatars": bool,
  "site:avatar_rating": oneOf(["G", "PG", "R", "X"]),
  "site:avatar_default": oneOf([
    "mystery",
    "blank",
    "gravatar",
    "identicon",
    "wavatar",
    "monsterid",
    "retro",
    "initials",
  ]),
  "site:avatar_provider": oneOf(["gravatar", "none"]),
  // Media
  "site:thumbnail_size_w": integer(0, 10_000),
  "site:thumbnail_size_h": integer(0, 10_000),
  "site:thumbnail_crop": bool,
  "site:medium_size_w": integer(0, 10_000),
  "site:medium_size_h": integer(0, 10_000),
  "site:large_size_w": integer(0, 10_000),
  "site:large_size_h": integer(0, 10_000),
  "site:uploads_use_yearmonth_folders": bool,
  "site:image_output_format": oneOf(["jpeg", "webp", "webp_all", "avif"]),
  "site:strip_exif": bool,
  // Permalinks
  "site:permalink_structure": z
    .string()
    .max(200)
    .refine(validStructure, msg("Use the listed structure tags.")),
  "site:category_base": text(100),
  "site:tag_base": text(100),
  "site:trailing_slash": oneOf(["default", "always", "never"]),
  // Privacy
  "site:page_for_privacy_policy": text(64),
  // Security (CSP); stored only, not applied to responses yet (docs/06 §11.8).
  "site:csp_mode": oneOf(["report", "enforce", "off"]),
  "site:csp_admin_scripts": bool,
  "site:csp_extra_connect-src": cspSources(),
  "site:csp_extra_font-src": cspSources(),
  "site:csp_extra_style-src": cspSources(),
  "site:csp_extra_img-src": cspSources(),
  "site:csp_extra_frame-src": cspSources(),
  "site:csp_extra_script-src": cspSources(),
  // Site settings (docs/06 §11.10)
  "site:logo": text(500),
  "site:logo_dark": text(500),
  "site:favicon": text(500),
  "site:site_icon": text(500),
  "site:social_x": text(500),
  "site:social_facebook": text(500),
  "site:social_instagram": text(500),
  "site:social_linkedin": text(500),
  "site:social_youtube": text(500),
  "site:social_github": text(500),
  "site:social_bluesky": text(500),
  "site:social_mastodon": text(500),
  "site:social_tiktok": text(500),
  "site:og_default_image": text(500),
  "site:title_separator": text(20),
  // SEO plugin (docs/11 seo)
  "site:seo_home_title": text(200),
  "site:seo_home_description": text(500),
  "site:seo_google_verify": text(200),
  "site:seo_bing_verify": text(200),
  "site:robots_txt": text(5000),
  "site:seo_twitter_card": oneOf(["summary_large_image", "summary"]),
  "site:seo_og": bool,
  "site:seo_twitter": bool,
  "site:seo_kg_type": oneOf(["Organization", "Person"]),
  "site:seo_kg_name": text(200),
  "site:seo_kg_logo": text(2000),
  "site:seo_social_profiles": text(2000),
  "site:seo_monitor_ignore": text(2000),
  "site:seo_monitor_limit": integer(10, 100_000),
  // Appearance → Styles runtime token overrides (docs/12 §5).
  "site:theme_tokens": themeTokensSchema,
  "site:block_styles": blockStylesSchema,
  // Other core settings written by existing screens.
  "site:max_upload_size": integer(1, 1_000_000_000_000),
  "site:revisions_keep": integer(0, 1_000_000),
  "site:media_optimize_enabled": bool,
  "site:media_keep_original": bool,
  "site:media_quality": integer(1, 100),
  "site:users_can_register": bool,
  "site:default_role": oneOf(["subscriber", "contributor", "author", "editor", "administrator"]),
}

const DYNAMIC_SETTINGS: { pattern: RegExp; schema: z.ZodType }[] = [
  { pattern: /^site:permalink_[a-z0-9_]+$/, schema: z.string().max(200) },
]

const siteKey = z.string().regex(/^site:[a-z0-9_-]+$/)

function settingSchema(key: string): z.ZodType | undefined {
  return SITE_SETTINGS[key] ?? DYNAMIC_SETTINGS.find((entry) => entry.pattern.test(key))?.schema
}

const CSP_KEYS = Object.keys(SITE_SETTINGS).filter((key) => key.startsWith("site:csp_extra_"))

/** Validates a `site:*` patch; output values are coerced (numbers/booleans). */
export const optionsPatchSchema = z.record(siteKey, z.unknown()).transform((data, ctx) => {
  const values: Record<string, unknown> = {}
  const allowEval = data["site:csp_admin_scripts"] === true
  for (const [key, value] of Object.entries(data)) {
    const schema = settingSchema(key)
    if (!schema) {
      ctx.addIssue({ code: "custom", path: [key], message: msg("Unknown setting.") })
      continue
    }
    const result = schema.safeParse(value)
    if (result.success) values[key] = result.data
    else {
      for (const issue of result.error.issues) {
        ctx.addIssue({ code: "custom", path: [key], message: issue.message })
      }
    }
  }
  if (!allowEval) {
    for (const key of CSP_KEYS) {
      const value = values[key]
      if (typeof value === "string" && /'unsafe-eval'/.test(value)) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: msg("Allow 'unsafe-eval' only when administrators may add scripts."),
        })
      }
    }
  }
  return values
})

export type SettingsValidation =
  | { ok: true; values: Record<string, unknown> }
  | { ok: false; errors: Record<string, string> }

/** Form helper: returns per-key error messages instead of throwing. */
export function validateSiteSettings(input: Record<string, unknown>): SettingsValidation {
  const result = optionsPatchSchema.safeParse(input)
  if (result.success) return { ok: true, values: result.data }
  const errors: Record<string, string> = {}
  for (const issue of result.error.issues) {
    const key = issue.path.join(".")
    if (key && !errors[key]) errors[key] = issue.message
  }
  return { ok: false, errors }
}
