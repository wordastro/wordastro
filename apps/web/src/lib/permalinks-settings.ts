// Settings → Permalinks (docs/06 §11.6): preset selector, custom structure and
// per-collection patterns. `loadPermalinkConfig` already reads both stored keys.
import type { ServiceContext } from "@wa/core"
import { getOptions, setOptions, validateSiteSettings } from "@wa/core"
import { msg } from "@wa/i18n"
import type { SettingsPageState } from "./settings-page"

type CollectionRef = { slug: string; label: string }

const PRESETS = [
  { value: "", label: msg("Plain") },
  { value: "/%year%/%monthnum%/%day%/%postname%/", label: msg("Day and name") },
  { value: "/%year%/%monthnum%/%postname%/", label: msg("Month and name") },
  { value: "/archives/%post_id%", label: msg("Numeric") },
  { value: "/%postname%/", label: msg("Post name") },
  { value: "custom", label: msg("Custom Structure") },
] as const

const KEYS = ["permalink_structure", "category_base", "tag_base", "trailing_slash"]
const DEFAULT_STRUCTURE = "/%postname%/"

export function permalinkPreset(structure: string): string {
  return PRESETS.some((preset) => preset.value === structure) ? structure : "custom"
}

export function permalinkFieldDefs(collections: CollectionRef[], values: Record<string, unknown>) {
  const structure = String(values.permalink_structure ?? DEFAULT_STRUCTURE)
  const preset = permalinkPreset(structure)
  return {
    preset,
    fields: [
      {
        name: "preset",
        label: msg("Common Settings"),
        type: "select" as const,
        value: preset,
        options: [...PRESETS],
      },
      {
        name: "permalink_structure",
        label: msg("Custom Structure"),
        type: "text" as const,
        value: preset === "custom" ? structure : "",
        description: msg(
          "Tags: %year%, %monthnum%, %day%, %hour%, %minute%, %second%, %post_id%, %postname%, %category%, %author%.",
        ),
      },
      {
        name: "category_base",
        label: msg("Category base"),
        type: "text" as const,
        value: values.category_base ?? "",
      },
      {
        name: "tag_base",
        label: msg("Tag base"),
        type: "text" as const,
        value: values.tag_base ?? "",
      },
      {
        name: "trailing_slash",
        label: msg("Trailing slash"),
        type: "select" as const,
        value: values.trailing_slash ?? "default",
        options: [
          { value: "default", label: msg("Default (follow the structure)") },
          { value: "always", label: msg("Always") },
          { value: "never", label: msg("Never") },
        ],
      },
      ...collections.map((collection) => ({
        name: `permalink_${collection.slug}`,
        label: `${collection.label} permalink`,
        type: "text" as const,
        value: values[`permalink_${collection.slug}`] ?? "",
        description: `Example: /${collection.slug}/{slug}; leave empty to use the site structure.`,
      })),
    ],
  }
}

export async function loadPermalinks(
  ctx: ServiceContext,
  collections: CollectionRef[],
): Promise<Record<string, unknown>> {
  const keys = [...KEYS, ...collections.map((collection) => `permalink_${collection.slug}`)]
  const stored = await getOptions(
    ctx,
    keys.map((key) => `site:${key}`),
  )
  const values = Object.fromEntries(
    Object.entries(stored).map(([key, value]) => [key.slice(5), value]),
  )
  return { permalink_structure: DEFAULT_STRUCTURE, trailing_slash: "default", ...values }
}

export async function savePermalinks(
  ctx: ServiceContext,
  collections: CollectionRef[],
  form: FormData,
): Promise<SettingsPageState> {
  const preset = String(form.get("preset") ?? "")
  const structure =
    preset === "custom" ? String(form.get("permalink_structure") ?? "").trim() : preset
  const values: Record<string, unknown> = {
    "site:permalink_structure": structure,
    "site:category_base": String(form.get("category_base") ?? "").trim(),
    "site:tag_base": String(form.get("tag_base") ?? "").trim(),
    "site:trailing_slash": String(form.get("trailing_slash") ?? "default"),
  }
  for (const collection of collections) {
    values[`site:permalink_${collection.slug}`] = String(
      form.get(`permalink_${collection.slug}`) ?? "",
    ).trim()
  }
  const result = validateSiteSettings(values)
  if (!result.ok) {
    const errors: Record<string, string> = {}
    for (const [key, message] of Object.entries(result.errors))
      errors[key.replace(/^site:/, "")] = message
    if (preset === "custom" && structure === "")
      errors.permalink_structure = msg("Enter a custom structure.")
    return {
      notice: {
        kind: "error",
        message: msg("Settings were not saved. Check the highlighted fields."),
      },
      errors,
      values: Object.fromEntries(
        Object.entries(values).map(([key, value]) => [key.slice(5), value]),
      ),
    }
  }
  const saved = await setOptions(ctx, result.values)
  return {
    notice: { kind: "success", message: msg("Settings saved.") },
    errors: {},
    values: Object.fromEntries(Object.entries(saved).map(([key, value]) => [key.slice(5), value])),
  }
}
