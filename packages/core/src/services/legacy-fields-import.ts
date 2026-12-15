// Legacy field export import (docs/11 §11, docs/11 §40): maps third-party field group exports to
// the native field_groups format, preserving defaults, choices, wrappers and conditional rules.
import { z } from "zod"
import { type FieldDefInput, LOCATION_PARAMS } from "./field-groups.ts"

const LEGACY_TYPES: Record<string, string> = {
  text: "text",
  textarea: "textarea",
  number: "number",
  range: "range",
  email: "email",
  url: "url",
  password: "password",
  image: "image",
  file: "file",
  wysiwyg: "richText",
  oembed: "oembed",
  gallery: "gallery",
  select: "select",
  checkbox: "checkbox",
  radio: "radio",
  button_group: "buttonGroup",
  true_false: "trueFalse",
  link: "link",
  post_object: "postObject",
  page_link: "pageLink",
  relationship: "relationship",
  taxonomy: "taxonomy",
  user: "user",
  google_map: "map",
  date_picker: "datePicker",
  date_time_picker: "dateTimePicker",
  time_picker: "timePicker",
  color_picker: "colorPicker",
  icon_picker: "iconPicker",
  message: "message",
  accordion: "accordion",
  tab: "tab",
  group: "group",
  repeater: "repeater",
  flexible_content: "flexibleContent",
  clone: "clone",
}

const PARAMS: Record<string, string> = {
  post_type: "postType",
  post_template: "postTemplate",
  post_status: "postStatus",
  post_format: "postFormat",
  post_category: "postCategory",
  post_taxonomy: "postTaxonomy",
  post: "post",
  page_template: "pageTemplate",
  page_type: "pageType",
  page_parent: "pageParent",
  page: "page",
  current_user: "currentUser",
  current_user_role: "currentUserRole",
  user_form: "userForm",
  user_role: "userRole",
  taxonomy: "taxonomy",
  attachment: "attachment",
  comment: "comment",
  widget: "widget",
  nav_menu: "navMenu",
  nav_menu_item: "navMenuItem",
  block: "block",
  options_page: "optionsPage",
}

const ruleSchema = z
  .object({
    param: z.string(),
    operator: z.string().default("=="),
    value: z.unknown().optional(),
  })
  .passthrough()

const fieldSchema = z
  .object({
    key: z.string().optional(),
    label: z.string().optional(),
    name: z.string().optional(),
    type: z.string().default("text"),
    instructions: z.string().optional(),
    required: z.union([z.boolean(), z.number()]).optional(),
    default_value: z.unknown().optional(),
    choices: z.unknown().optional(),
    conditional_logic: z.unknown().optional(),
    wrapper: z
      .object({
        width: z.union([z.string(), z.number()]).optional(),
        class: z.string().optional(),
        id: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough()

const groupSchema = z
  .object({
    key: z.string().optional(),
    title: z.string().min(1),
    active: z.union([z.boolean(), z.number()]).optional(),
    location: z.array(z.array(ruleSchema)).optional(),
    fields: z.array(fieldSchema).optional(),
    menu_order: z.number().optional(),
    description: z.string().optional(),
  })
  .passthrough()

type LegacyParam = (typeof LOCATION_PARAMS)[number]
type LegacyRule = { param: LegacyParam; operator: "==" | "!="; value: string }

export interface LegacyImportGroup {
  key?: string
  title: string
  active: boolean
  location: LegacyRule[][]
  fields: FieldDefInput[]
  menuOrder: number
  settings: Record<string, unknown>
}

export interface LegacyImportResult {
  groups: LegacyImportGroup[]
  unknownTypes: string[]
}

function bool(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true"
}

function slugName(raw: z.infer<typeof fieldSchema>, fallback: string): string {
  const candidate = (raw.name?.trim() || raw.label?.trim() || fallback)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
  return /^[a-z_]/.test(candidate)
    ? candidate.slice(0, 64)
    : `field_${candidate.slice(0, 50) || "value"}`
}

function choicesOf(value: unknown): FieldDefInput["options"] | undefined {
  if (Array.isArray(value)) {
    const options = value
      .map((item) =>
        item && typeof item === "object"
          ? {
              value: String((item as Record<string, unknown>).value ?? ""),
              label: String((item as Record<string, unknown>).label ?? ""),
            }
          : typeof item === "string"
            ? { value: item, label: item }
            : null,
      )
      .filter((item): item is { value: string; label: string } => Boolean(item?.value))
    return options.length ? options : undefined
  }
  if (value && typeof value === "object") {
    const options = Object.entries(value as Record<string, unknown>)
      .map(([option, label]) => ({ value: option, label: String(label || option) }))
      .filter((option) => option.value)
    return options.length ? options : undefined
  }
  return undefined
}

function wrapperOf(raw: z.infer<typeof fieldSchema>): FieldDefInput["wrapper"] | undefined {
  if (!raw.wrapper) return undefined
  const width = Number(raw.wrapper.width)
  const wrapper = {
    ...(Number.isFinite(width) && width >= 1 && width <= 100 ? { width: Math.round(width) } : {}),
    ...(raw.wrapper.class?.trim() ? { class: raw.wrapper.class.trim().slice(0, 500) } : {}),
    ...(/^[A-Za-z][\w-]{0,63}$/.test(raw.wrapper.id ?? "") ? { id: raw.wrapper.id } : {}),
  }
  return Object.keys(wrapper).length ? wrapper : undefined
}

function locationOf(raw: z.infer<typeof groupSchema>): LegacyImportGroup["location"] {
  return (raw.location ?? [])
    .map((rules): LegacyRule[] =>
      rules.map((rule) => {
        const param = PARAMS[rule.param] ?? rule.param
        const known = (LOCATION_PARAMS as readonly string[]).includes(param)
          ? (param as LegacyParam)
          : ("postType" as const)
        return {
          param: known,
          operator: rule.operator === "!=" ? ("!=" as const) : ("==" as const),
          value: String(rule.value ?? ""),
        }
      }),
    )
    .filter((rules) => rules.length > 0)
}

/** Validates an legacy JSON export and maps it to importable field groups. */
export function parseLegacyFieldGroups(raw: unknown): LegacyImportResult {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? Object.values(raw) : null
  const parsed = z.array(groupSchema).safeParse(list)
  if (!parsed.success) {
    throw new Error("This file is not a field group export.")
  }
  const unknownTypes = new Set<string>()
  const groups = parsed.data.map((group) => {
    const used = new Set<string>()
    const fields: FieldDefInput[] = []
    for (const [index, rawField] of (group.fields ?? []).entries()) {
      const mapped = LEGACY_TYPES[rawField.type] ?? "json"
      if (!LEGACY_TYPES[rawField.type]) unknownTypes.add(rawField.type)
      let name = slugName(rawField, `field_${index + 1}`)
      let suffix = 1
      while (used.has(name)) name = `${name}_${suffix++}`
      used.add(name)
      const options = choicesOf(rawField.choices)
      const wrapper = wrapperOf(rawField)
      fields.push({
        name,
        label: rawField.label?.trim() || name,
        type: mapped as FieldDefInput["type"],
        ...(rawField.required !== undefined ? { required: bool(rawField.required) } : {}),
        ...(rawField.instructions?.trim() ? { instructions: rawField.instructions.trim() } : {}),
        ...(rawField.default_value !== undefined && rawField.default_value !== ""
          ? { defaultValue: rawField.default_value }
          : {}),
        ...(options ? { options } : {}),
        ...(rawField.conditional_logic ? { conditionalLogic: rawField.conditional_logic } : {}),
        ...(wrapper ? { wrapper } : {}),
      })
    }
    return {
      ...(group.key ? { key: group.key } : {}),
      title: group.title.trim().slice(0, 200),
      active: group.active === undefined ? true : bool(group.active),
      location: locationOf(group),
      fields,
      menuOrder: group.menu_order ?? 0,
      settings: group.description ? { description: group.description } : {},
    }
  })
  return { groups, unknownTypes: [...unknownTypes] }
}
