// Shared behaviour for Settings pages (docs/06 §11): field config -> @wa/admin form,
// one options round-trip, and server-side validation through the core zod schema.
import type { SettingsField, SettingsNotice } from "@wa/admin/form-types"
import { getOptions, type ServiceContext, setOptions, validateSiteSettings } from "@wa/core"
import { msg } from "@wa/i18n"

export interface SettingDef {
  /** Without the `site:` prefix. */
  key: string
  label: string
  type: SettingsField["type"]
  description?: string
  options?: { value: string; label: string }[]
  default?: unknown
}

export interface SettingsPageState {
  notice: SettingsNotice | null
  errors: Record<string, string>
  values: Record<string, unknown>
}

const prefixed = (defs: SettingDef[]) => defs.map((def) => `site:${def.key}`)

/** Stored values without the prefix, with defaults for keys never saved. */
export async function loadSettings(
  ctx: ServiceContext,
  defs: SettingDef[],
): Promise<Record<string, unknown>> {
  const stored = await getOptions(ctx, prefixed(defs))
  const values: Record<string, unknown> = {}
  for (const def of defs) {
    const value = stored[`site:${def.key}`]
    values[def.key] = value === undefined || value === null ? def.default : value
  }
  return values
}

export function settingsFields(
  defs: SettingDef[],
  values: Record<string, unknown>,
): SettingsField[] {
  return defs.map((def) => ({
    name: def.key,
    label: def.label,
    type: def.type,
    value: values[def.key] ?? def.default,
    description: def.description,
    options: def.options ? withCurrent(def.options, values[def.key]) : undefined,
  }))
}

/** Keeps a stored value visible when the dynamic list is empty or no longer offers it. */
function withCurrent(
  options: { value: string; label: string }[],
  value: unknown,
): { value: string; label: string }[] {
  if (value === undefined || value === null || value === "") return options
  const text = String(value)
  return options.some((option) => option.value === text)
    ? options
    : [{ value: text, label: text }, ...options]
}

export async function saveSettings(
  ctx: ServiceContext,
  defs: SettingDef[],
  form: FormData,
): Promise<SettingsPageState> {
  const raw: Record<string, unknown> = {}
  for (const def of defs) {
    raw[`site:${def.key}`] =
      def.type === "checkbox" ? form.get(def.key) === "1" : String(form.get(def.key) ?? "").trim()
  }
  const result = validateSiteSettings(raw)
  if (!result.ok) {
    const errors: Record<string, string> = {}
    for (const [key, message] of Object.entries(result.errors)) {
      errors[key.replace(/^site:/, "")] = message
    }
    return {
      notice: {
        kind: "error",
        message: msg("Settings were not saved. Check the highlighted fields."),
      },
      errors,
      values: Object.fromEntries(Object.entries(raw).map(([key, value]) => [key.slice(5), value])),
    }
  }
  const saved = await setOptions(ctx, result.values)
  return {
    notice: { kind: "success", message: msg("Settings saved.") },
    errors: {},
    values: Object.fromEntries(Object.entries(saved).map(([key, value]) => [key.slice(5), value])),
  }
}
