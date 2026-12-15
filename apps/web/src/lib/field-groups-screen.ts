// Custom Fields → Field Groups screens (docs/11 custom fields): list and editor load/save via the
// field-groups service; saving mirrors collection fields so entry editors pick them up.
import {
  CUSTOM_FIELD_TYPES,
  createFieldGroup,
  deleteFieldGroup,
  duplicateFieldGroup,
  type FieldDefInput,
  type FieldGroupView,
  getFieldGroup,
  importFieldGroups,
  LOCATION_PARAMS,
  listCollections,
  listFieldGroups,
  parseLegacyFieldGroups,
  ServiceError,
  updateFieldGroup,
} from "@wa/core"
import type { AstroGlobal } from "astro"
import { type AdminContext, requireAdmin } from "./admin"

export const FIELD_GROUPS = "/wa-admin/custom-fields/field-groups"

export interface FieldGroupNotice {
  kind: "success" | "error"
  message: string
}

export interface FieldGroupListItem {
  key: string
  title: string
  active: boolean
  location: string
  fieldCount: number
  updatedAt: string
}

function locationSummary(group: FieldGroupView): string {
  if (group.location.length === 0) return "—"
  return group.location
    .map((rules) =>
      rules.map((rule) => `${rule.param} ${rule.operator} ${rule.value}`).join(" and "),
    )
    .join(" or ")
}

export interface FieldGroupsListScreen {
  admin: AdminContext
  items: FieldGroupListItem[]
  counts: { all: number; active: number; inactive: number }
  notice: FieldGroupNotice | null
}

export async function loadFieldGroupsScreen(
  Astro: AstroGlobal,
): Promise<FieldGroupsListScreen | Response> {
  const admin = await requireAdmin(Astro, "schema:manage")
  if (admin instanceof Response) return admin
  let notice: FieldGroupNotice | null = null
  if (Astro.request.method === "POST") {
    const form = await Astro.request.formData()
    const key = String(form.get("key") ?? "")
    try {
      if (form.get("do") === "delete" && key) {
        await deleteFieldGroup(admin.ctx, key)
        return Astro.redirect(`${FIELD_GROUPS}?message=deleted`, 303)
      }
      if (form.get("do") === "duplicate" && key) {
        const copy = await duplicateFieldGroup(admin.ctx, key)
        return Astro.redirect(
          `${FIELD_GROUPS}?message=${encodeURIComponent(`Field group duplicated as ${copy.title}.`)}`,
          303,
        )
      }
      if (form.get("do") === "import-legacy") {
        const upload = form.get("file")
        if (!(upload instanceof File) || upload.size === 0) {
          notice = { kind: "error", message: "Choose a legacy field JSON file to import." }
          Astro.response.status = 422
        } else {
          let parsed: ReturnType<typeof parseLegacyFieldGroups> | null = null
          try {
            parsed = parseLegacyFieldGroups(JSON.parse(await upload.text()))
          } catch {
            parsed = null
          }
          if (!parsed) {
            notice = { kind: "error", message: "The file is not a legacy field group export." }
            Astro.response.status = 422
          } else {
            const result = await importFieldGroups(admin.ctx, { groups: parsed.groups })
            const unknown = parsed.unknownTypes.length
              ? ` ${parsed.unknownTypes.length} unknown type(s) became JSON.`
              : ""
            return Astro.redirect(
              `${FIELD_GROUPS}?message=${encodeURIComponent(`Imported legacy field groups: ${result.created} created, ${result.updated} updated.${unknown}`)}`,
              303,
            )
          }
        }
      } else if (form.get("do") === "import") {
        const upload = form.get("file")
        if (!(upload instanceof File) || upload.size === 0) {
          notice = { kind: "error", message: "Choose a JSON file to import." }
          Astro.response.status = 422
        } else {
          let parsed: unknown
          try {
            parsed = JSON.parse(await upload.text())
          } catch {
            parsed = null
          }
          const groups = Array.isArray(parsed)
            ? parsed
            : parsed &&
                typeof parsed === "object" &&
                Array.isArray((parsed as { groups?: unknown }).groups)
              ? (parsed as { groups: unknown[] }).groups
              : null
          if (!groups) {
            notice = { kind: "error", message: "The file is not a field group export." }
            Astro.response.status = 422
          } else {
            const result = await importFieldGroups(admin.ctx, { groups })
            return Astro.redirect(
              `${FIELD_GROUPS}?message=${encodeURIComponent(`Imported field groups: ${result.created} created, ${result.updated} updated.`)}`,
              303,
            )
          }
        }
      } else {
        return Astro.redirect(`${FIELD_GROUPS}?message=deleted`, 303)
      }
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      notice = { kind: "error", message: error.message }
      Astro.response.status = error.status
    }
  }
  const query = {
    s: Astro.url.searchParams.get("s") ?? undefined,
    status: (Astro.url.searchParams.get("status") ?? undefined) as
      | "all"
      | "active"
      | "inactive"
      | undefined,
  }
  const data = await listFieldGroups(admin.ctx, query)
  if (!notice && Astro.url.searchParams.get("message") === "deleted") {
    notice = { kind: "success", message: "Field group deleted." }
  } else if (!notice && Astro.url.searchParams.get("message")) {
    notice = { kind: "success", message: Astro.url.searchParams.get("message") ?? "" }
  }
  return {
    admin,
    counts: data.counts,
    items: data.items.map((group) => ({
      key: group.key,
      title: group.title,
      active: group.active,
      location: locationSummary(group),
      fieldCount: group.fields.length,
      updatedAt: group.updatedAt,
    })),
    notice,
  }
}

export type EditorLocationRule = {
  param: (typeof LOCATION_PARAMS)[number]
  operator: "==" | "!="
  value: string
}

export interface FieldGroupEditorValues {
  title: string
  active: boolean
  menuOrder: number
  postType: string
  location: EditorLocationRule[][]
  fields: FieldDefInput[]
}

export interface FieldGroupEditorScreen {
  admin: AdminContext
  key: string | null
  notice: FieldGroupNotice | null
  values: FieldGroupEditorValues
  collections: { slug: string; label: string }[]
  types: readonly string[]
  locationParams: readonly string[]
  errors: Record<string, string>
}

function firstPostType(group: FieldGroupView): string {
  for (const rules of group.location) {
    for (const rule of rules) {
      if (rule.param === "postType" && rule.operator === "==") return rule.value
    }
  }
  return ""
}

function parseLocation(raw: FormDataEntryValue | null): EditorLocationRule[][] {
  if (typeof raw !== "string" || !raw.trim()) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  return parsed
    .slice(0, 20)
    .map((group) =>
      (Array.isArray(group) ? group : [])
        .slice(0, 50)
        .flatMap((rawRule) => {
          if (!rawRule || typeof rawRule !== "object") return []
          const rule = rawRule as Record<string, unknown>
          const param = String(rule.param ?? "")
          if (!(LOCATION_PARAMS as readonly string[]).includes(param)) return []
          return [
            {
              param: param as EditorLocationRule["param"],
              operator: rule.operator === "!=" ? ("!=" as const) : ("==" as const),
              value: String(rule.value ?? "").slice(0, 200),
            },
          ]
        })
        .filter((rule) => rule.value),
    )
    .filter((group) => group.length > 0)
}

function valuesOf(group: FieldGroupView): FieldGroupEditorValues {
  return {
    title: group.title,
    active: group.active,
    menuOrder: group.menuOrder,
    postType: firstPostType(group),
    location: group.location
      .map((rules) =>
        rules
          .filter((rule) => !(rule.param === "postType" && rule.operator === "=="))
          .map((rule) => ({
            param: rule.param as EditorLocationRule["param"],
            operator: rule.operator,
            value: rule.value,
          })),
      )
      .filter((rules) => rules.length > 0),
    fields: group.fields,
  }
}

function parseFieldRows(raw: unknown): FieldDefInput[] {
  if (typeof raw !== "string" || !raw.trim()) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const out: FieldDefInput[] = []
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue
    const row = item as Record<string, unknown>
    const name = String(row.name ?? "").trim()
    if (!name) continue
    const type = CUSTOM_FIELD_TYPES.includes(row.type as (typeof CUSTOM_FIELD_TYPES)[number])
      ? (row.type as (typeof CUSTOM_FIELD_TYPES)[number])
      : "text"
    const optionsRaw = Array.isArray(row.options)
      ? row.options.map(String)
      : typeof row.options === "string"
        ? row.options
            .split(/[\n,]/)
            .map((value) => value.trim())
            .filter(Boolean)
        : undefined
    const kind = String(type)
    const rawDefault =
      typeof row.defaultValue === "string" ? row.defaultValue.trim() : row.defaultValue
    let defaultValue: unknown
    if (rawDefault !== undefined && rawDefault !== null && rawDefault !== "") {
      if (kind === "boolean" || kind === "trueFalse") {
        defaultValue = rawDefault === true || rawDefault === "true" || rawDefault === "1"
      } else if (kind === "number" || kind === "integer" || kind === "range") {
        const number = Number(rawDefault)
        defaultValue = Number.isFinite(number) ? number : undefined
      } else if (
        kind === "json" ||
        kind === "repeater" ||
        kind === "group" ||
        kind === "flexibleContent" ||
        kind === "blocks" ||
        kind === "object"
      ) {
        try {
          defaultValue = JSON.parse(String(rawDefault))
        } catch {
          defaultValue = String(rawDefault)
        }
      } else {
        defaultValue = String(rawDefault)
      }
    }
    out.push({
      ...(typeof row.key === "string" && row.key ? { key: row.key } : {}),
      name,
      label: String(row.label ?? "").trim() || undefined,
      type,
      required: Boolean(row.required),
      ...(defaultValue !== undefined ? { defaultValue } : {}),
      ...(typeof row.instructions === "string" && row.instructions.trim()
        ? { instructions: row.instructions.trim() }
        : {}),
      ...(optionsRaw && optionsRaw.length > 0 ? { options: optionsRaw } : {}),
      ...(row.conditionalLogic ? { conditionalLogic: row.conditionalLogic } : {}),
      ...(row.wrapper && typeof row.wrapper === "object" ? { wrapper: row.wrapper } : {}),
    })
  }
  return out
}

export async function loadFieldGroupEditor(
  Astro: AstroGlobal,
  rawKey: string | null,
): Promise<FieldGroupEditorScreen | Response> {
  const admin = await requireAdmin(Astro, "schema:manage")
  if (admin instanceof Response) return admin
  const key = rawKey && rawKey !== "new" ? rawKey : null
  const collections = (await listCollections(admin.ctx))
    .filter((collection) => collection.active)
    .map((collection) => ({ slug: collection.slug, label: collection.label }))
  let notice: FieldGroupNotice | null = null
  let values: FieldGroupEditorValues = {
    title: "",
    active: true,
    menuOrder: 0,
    postType: "",
    location: [],
    fields: [],
  }
  let errors: Record<string, string> = {}
  if (key) {
    const group = await getFieldGroup(admin.ctx, key).catch((error: unknown) => {
      if (error instanceof ServiceError && error.status === 404) return null
      throw error
    })
    if (!group) return new Response(null, { status: 404 })
    values = valuesOf(group)
  }
  if (Astro.request.method === "POST") {
    const form = await Astro.request.formData()
    if (form.get("do") === "delete" && key) {
      await deleteFieldGroup(admin.ctx, key)
      return Astro.redirect(`${FIELD_GROUPS}?message=deleted`, 303)
    }
    const submitted: FieldGroupEditorValues = {
      title: String(form.get("title") ?? "").trim(),
      active: form.get("active") === "1",
      menuOrder: Number.parseInt(String(form.get("menu_order") ?? "0"), 10) || 0,
      postType: String(form.get("post_type") ?? "").trim(),
      location: parseLocation(form.get("location")),
      fields: parseFieldRows(form.get("fields")),
    }
    values = submitted
    const groups = submitted.location.map((rules) => [...rules])
    if (submitted.postType) {
      const quick = {
        param: "postType" as const,
        operator: "==" as const,
        value: submitted.postType,
      }
      if (groups.length === 0) groups.push([quick])
      else (groups[0] as EditorLocationRule[]).push(quick)
    }
    const location = groups
    const input = {
      title: submitted.title,
      active: submitted.active,
      menuOrder: submitted.menuOrder,
      location,
      fields: submitted.fields,
    }
    try {
      const saved = key
        ? await updateFieldGroup(admin.ctx, key, input)
        : await createFieldGroup(admin.ctx, input)
      return Astro.redirect(`${FIELD_GROUPS}/${saved.key}?message=saved`, 303)
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      errors = error.fields ?? {}
      notice = { kind: "error", message: error.message }
      Astro.response.status = error.status
    }
  } else if (Astro.url.searchParams.get("message") === "saved") {
    notice = { kind: "success", message: "Field group saved." }
  }
  return {
    admin,
    key,
    notice,
    values,
    collections,
    types: CUSTOM_FIELD_TYPES,
    locationParams: LOCATION_PARAMS,
    errors,
  }
}
