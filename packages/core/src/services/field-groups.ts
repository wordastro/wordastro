// Custom field groups (docs/11 custom fields, docs/21 §9): definitions live in `field_groups`;
// groups with a `postType == <collection>` location mirror their top-level fields into the
// collection's `fields` table so entry validation and the Post tab use one source of truth.
import { collections, fieldGroups, fields, nowIso, ulid } from "@wa/db"
import { and, asc, eq } from "drizzle-orm"
import { z } from "zod"
import {
  invalidate,
  notFound,
  parseInput,
  requireCan,
  type ServiceContext,
  ServiceError,
} from "./context.ts"

export const CUSTOM_FIELD_TYPES = [
  "text",
  "textarea",
  "number",
  "range",
  "email",
  "url",
  "password",
  "image",
  "file",
  "richText",
  "oembed",
  "gallery",
  "select",
  "checkbox",
  "radio",
  "buttonGroup",
  "trueFalse",
  "link",
  "postObject",
  "pageLink",
  "relationship",
  "taxonomy",
  "user",
  "map",
  "datePicker",
  "dateTimePicker",
  "timePicker",
  "colorPicker",
  "iconPicker",
  "message",
  "accordion",
  "tab",
  "group",
  "repeater",
  "flexibleContent",
  "clone",
  "blocks",
  "json",
] as const

export const LOCATION_PARAMS = [
  "postType",
  "postTemplate",
  "postStatus",
  "postFormat",
  "postCategory",
  "postTaxonomy",
  "post",
  "pageTemplate",
  "pageType",
  "pageParent",
  "page",
  "currentUser",
  "currentUserRole",
  "userForm",
  "userRole",
  "taxonomy",
  "attachment",
  "comment",
  "widget",
  "navMenu",
  "navMenuItem",
  "block",
  "optionsPage",
] as const

export const locationRuleSchema = z.object({
  param: z.enum(LOCATION_PARAMS),
  operator: z.enum(["==", "!="]),
  value: z.string().max(200),
})

const optionSchema = z.union([
  z.string().max(200),
  z.object({ label: z.string().max(200), value: z.string().max(200) }),
])

export const fieldDefSchema = z
  .object({
    key: z.string().max(64).optional(),
    name: z
      .string()
      .regex(/^[a-z_][a-z0-9_-]*$/, "Use lowercase letters, digits, underscores or dashes")
      .max(64),
    label: z.string().trim().max(200).optional(),
    type: z.enum(CUSTOM_FIELD_TYPES),
    required: z.boolean().optional(),
    instructions: z.string().trim().max(1000).optional(),
    defaultValue: z.unknown().optional(),
    validation: z.record(z.string(), z.unknown()).optional(),
    options: z.array(optionSchema).max(100).optional(),
    conditionalLogic: z.unknown().optional(),
    showInList: z.boolean().optional(),
    hidden: z.boolean().optional(),
    wrapper: z
      .object({
        width: z.number().int().min(1).max(100).optional(),
        class: z.string().trim().max(500).optional(),
        id: z
          .string()
          .trim()
          .max(64)
          .regex(/^[A-Za-z][\w-]*$/)
          .optional(),
      })
      .optional(),
  })
  .passthrough()

export type FieldDefInput = z.infer<typeof fieldDefSchema>

const groupBase = {
  title: z.string().trim().min(1).max(200),
  active: z.boolean().optional(),
  location: z.array(z.array(locationRuleSchema).min(1)).max(20).optional(),
  fields: z.array(fieldDefSchema).max(200).optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  menuOrder: z.number().int().min(0).max(100_000).optional(),
}

export const fieldGroupCreateSchema = z.object({ ...groupBase })
export const fieldGroupUpdateSchema = z.object({ ...groupBase }).partial()
export const fieldGroupListSchema = z.object({
  s: z.string().trim().max(200).optional(),
  status: z.enum(["all", "active", "inactive"]).optional(),
})

export type FieldGroupCreateInput = z.input<typeof fieldGroupCreateSchema>
export type FieldGroupUpdateInput = z.input<typeof fieldGroupUpdateSchema>

export interface FieldGroupView {
  key: string
  title: string
  active: boolean
  location: { param: string; operator: "==" | "!="; value: string }[][]
  fields: FieldDefInput[]
  settings: Record<string, unknown>
  menuOrder: number
  status: string
  source: string
  revision: number
  modified: number
  createdAt: string
  updatedAt: string
}

export type LocationContext = Record<string, string | string[] | undefined>

/** Pure location evaluation (docs/11 §4): AND inside groups, OR across groups. */
export function matchLocation(
  location: readonly (readonly { param: string; operator: "==" | "!="; value: string }[])[],
  context: LocationContext,
): boolean {
  if (location.length === 0) return false
  return location.some((group) =>
    group.every((rule) => {
      const actual = context[rule.param]
      if (actual === undefined) return false
      const values = Array.isArray(actual) ? actual : [actual]
      const includes = values.includes(rule.value)
      return rule.operator === "==" ? includes : !includes
    }),
  )
}

function hexKey(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(7))
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")
  return `${prefix}_${hex.slice(0, 13)}`
}

function viewOf(row: typeof fieldGroups.$inferSelect): FieldGroupView {
  return {
    key: row.key,
    title: row.title,
    active: row.active,
    location: Array.isArray(row.location) ? (row.location as FieldGroupView["location"]) : [],
    fields: Array.isArray(row.fields) ? (row.fields as FieldDefInput[]) : [],
    settings: row.settings ?? {},
    menuOrder: row.menuOrder,
    status: row.status,
    source: row.source,
    revision: row.revision,
    modified: row.modified,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function withKeys(fieldsList: FieldDefInput[] | undefined): FieldDefInput[] {
  return (fieldsList ?? []).map((field) => ({
    ...field,
    key: field.key ?? hexKey("field"),
  }))
}

function mirroredCollections(location: FieldGroupView["location"], active: boolean): string[] {
  if (!active) return []
  const slugs = new Set<string>()
  for (const group of location) {
    for (const rule of group) {
      if (rule.param === "postType" && rule.operator === "==" && rule.value) slugs.add(rule.value)
    }
  }
  return [...slugs]
}

const LAYOUT_TYPES = new Set(["message", "accordion", "tab"])

async function syncMirror(ctx: ServiceContext, group: FieldGroupView): Promise<string[]> {
  const db = ctx.platform.db.client
  await db.delete(fields).where(eq(fields.groupId, group.key))
  const slugs = mirroredCollections(group.location, group.active)
  const touched: string[] = []
  for (const slug of slugs) {
    const [collection] = await db
      .select({ id: collections.id })
      .from(collections)
      .where(eq(collections.slug, slug))
    if (!collection) continue
    touched.push(slug)
    const now = nowIso()
    let order = 0
    for (const field of group.fields) {
      if (LAYOUT_TYPES.has(field.type)) continue
      const validation = {
        ...(field.validation ?? {}),
        ...(field.options?.length ? { options: field.options } : {}),
      }
      const values = {
        groupId: group.key,
        label: field.label?.trim() || field.name,
        type: field.type,
        required: field.required ?? false,
        instructions: field.instructions ?? null,
        defaultValue: field.defaultValue ?? null,
        validation: Object.keys(validation).length ? validation : null,
        conditional: field.conditionalLogic ?? null,
        wrapper: field.wrapper ?? null,
        sortOrder: order,
        updatedAt: now,
      }
      order += 1
      const [existing] = await db
        .select({ id: fields.id, groupId: fields.groupId })
        .from(fields)
        .where(and(eq(fields.collectionId, collection.id), eq(fields.slug, field.name)))
      if (existing) {
        await db.update(fields).set(values).where(eq(fields.id, existing.id))
      } else {
        await db.insert(fields).values({
          ...values,
          id: ulid(),
          collectionId: collection.id,
          groupId: group.key,
          slug: field.name,
          createdAt: now,
        })
      }
    }
  }
  return touched
}

function refreshCollections(ctx: ServiceContext, slugs: string[]): Promise<void> {
  return invalidate(
    ctx,
    slugs.map((slug) => `wa:collection:${slug}`),
  )
}

export async function listFieldGroups(
  ctx: ServiceContext,
  query: z.input<typeof fieldGroupListSchema> = {},
): Promise<{ items: FieldGroupView[]; counts: { all: number; active: number; inactive: number } }> {
  requireCan(ctx, "schema:manage")
  const data = parseInput(fieldGroupListSchema, query)
  const rows = await ctx.platform.db.client
    .select()
    .from(fieldGroups)
    .where(eq(fieldGroups.status, "publish"))
    .orderBy(asc(fieldGroups.menuOrder), asc(fieldGroups.title))
  let views = rows.map(viewOf)
  const counts = {
    all: views.length,
    active: views.filter((group) => group.active).length,
    inactive: views.filter((group) => !group.active).length,
  }
  if (data.status === "active") views = views.filter((group) => group.active)
  if (data.status === "inactive") views = views.filter((group) => !group.active)
  const needle = data.s?.toLowerCase()
  if (needle) {
    views = views.filter((group) => {
      const settingsDescription =
        typeof group.settings.description === "string" ? group.settings.description : ""
      return (
        group.title.toLowerCase().includes(needle) ||
        settingsDescription.toLowerCase().includes(needle) ||
        group.key.toLowerCase().includes(needle)
      )
    })
  }
  return { items: views, counts }
}

export async function getFieldGroup(ctx: ServiceContext, key: string): Promise<FieldGroupView> {
  requireCan(ctx, "schema:manage")
  const [row] = await ctx.platform.db.client
    .select()
    .from(fieldGroups)
    .where(eq(fieldGroups.key, key))
  if (!row) throw notFound("Field group")
  return viewOf(row)
}

export async function createFieldGroup(
  ctx: ServiceContext,
  input: FieldGroupCreateInput,
): Promise<FieldGroupView> {
  requireCan(ctx, "schema:manage")
  const data = parseInput(fieldGroupCreateSchema, input)
  const now = nowIso()
  const row = {
    key: hexKey("group"),
    title: data.title,
    active: data.active ?? true,
    location: data.location ?? [],
    fields: withKeys(data.fields),
    settings: data.settings ?? {},
    localJsonHash: null,
    menuOrder: data.menuOrder ?? 0,
    status: "publish",
    source: "db",
    modified: Math.floor(Date.now() / 1000),
    revision: 1,
    createdAt: now,
    updatedAt: now,
  }
  await ctx.platform.db.client.insert(fieldGroups).values(row)
  const view = viewOf(row as unknown as typeof fieldGroups.$inferSelect)
  const touched = await syncMirror(ctx, view)
  await refreshCollections(ctx, touched)
  return view
}

export async function updateFieldGroup(
  ctx: ServiceContext,
  key: string,
  input: FieldGroupUpdateInput,
): Promise<FieldGroupView> {
  requireCan(ctx, "schema:manage")
  const current = await getFieldGroup(ctx, key)
  const data = parseInput(fieldGroupUpdateSchema, input)
  const fieldsNext =
    data.fields === undefined ? current.fields : withKeys(data.fields as FieldDefInput[])
  const now = nowIso()
  const next: FieldGroupView = {
    ...current,
    title: data.title ?? current.title,
    active: data.active ?? current.active,
    location: data.location !== undefined ? data.location : current.location,
    fields: fieldsNext,
    settings: data.settings !== undefined ? data.settings : current.settings,
    menuOrder: data.menuOrder ?? current.menuOrder,
    revision: current.revision + 1,
    modified: Math.floor(Date.now() / 1000),
    updatedAt: now,
  }
  await ctx.platform.db.client
    .update(fieldGroups)
    .set({
      title: next.title,
      active: next.active,
      location: next.location,
      fields: next.fields,
      settings: next.settings,
      menuOrder: next.menuOrder,
      revision: next.revision,
      modified: next.modified,
      updatedAt: now,
    })
    .where(eq(fieldGroups.key, key))
  const touched = await syncMirror(ctx, next)
  await refreshCollections(ctx, touched)
  return next
}

/** Copies a field group as an inactive draft with fresh field keys (fields/field-groups duplicate). */
export async function duplicateFieldGroup(
  ctx: ServiceContext,
  key: string,
): Promise<FieldGroupView> {
  requireCan(ctx, "schema:manage")
  const source = await getFieldGroup(ctx, key)
  const fieldsCopy = source.fields.map((field) => {
    const { key: _oldKey, ...rest } = field
    return rest
  })
  return createFieldGroup(ctx, {
    title: `${source.title} copy`.slice(0, 200),
    active: false,
    location: source.location as FieldGroupCreateInput["location"],
    fields: fieldsCopy,
    settings: source.settings,
    menuOrder: source.menuOrder,
  })
}

export const fieldGroupImportSchema = z.object({
  groups: z
    .array(fieldGroupCreateSchema.extend({ key: z.string().min(1).max(64).optional() }))
    .min(1)
    .max(100),
})

export interface FieldGroupExport {
  key: string
  title: string
  active: boolean
  location: FieldGroupView["location"]
  fields: FieldDefInput[]
  settings: Record<string, unknown>
  menuOrder: number
}

/** Portable JSON representation of field groups (docs/11 §10); restorable via import. */
export async function exportFieldGroups(ctx: ServiceContext): Promise<FieldGroupExport[]> {
  requireCan(ctx, "schema:manage")
  const groups = (await listFieldGroups(ctx)).items
  return groups.map((group) => ({
    key: group.key,
    title: group.title,
    active: group.active,
    location: group.location,
    fields: group.fields,
    settings: group.settings,
    menuOrder: group.menuOrder,
  }))
}

/** Imports exported groups: existing keys are updated, new titles/groups are created. */
export async function importFieldGroups(
  ctx: ServiceContext,
  input: z.input<typeof fieldGroupImportSchema>,
): Promise<{ created: number; updated: number; groups: FieldGroupView[] }> {
  requireCan(ctx, "schema:manage")
  const data = parseInput(fieldGroupImportSchema, input)
  let created = 0
  let updated = 0
  const saved: FieldGroupView[] = []
  for (const group of data.groups) {
    const { key, ...payload } = group
    const existing = key
      ? await ctx.platform.db.client
          .select({ key: fieldGroups.key })
          .from(fieldGroups)
          .where(eq(fieldGroups.key, key))
      : []
    if (key && existing.length > 0) {
      saved.push(await updateFieldGroup(ctx, key, payload))
      updated += 1
    } else {
      saved.push(await createFieldGroup(ctx, payload))
      created += 1
    }
  }
  return { created, updated, groups: saved }
}

export async function deleteFieldGroup(
  ctx: ServiceContext,
  key: string,
): Promise<{ key: string; deleted: true }> {
  requireCan(ctx, "schema:manage")
  const current = await getFieldGroup(ctx, key)
  if (current.source === "code") {
    throw new ServiceError(
      409,
      "FIELD_GROUP_CODE",
      "Field groups defined in code cannot be deleted",
    )
  }
  const db = ctx.platform.db.client
  await db.delete(fields).where(eq(fields.groupId, key))
  await db.delete(fieldGroups).where(eq(fieldGroups.key, key))
  await refreshCollections(ctx, mirroredCollections(current.location, true))
  return { key, deleted: true }
}

/** Active field groups whose location rules match an entry editor collection (for panel display). */
export async function entryFieldGroups(
  ctx: ServiceContext,
  collectionSlug: string,
  context: LocationContext = {},
): Promise<{ key: string; title: string; settings: Record<string, unknown> }[]> {
  requireCan(ctx, "content:read")
  const rows = await ctx.platform.db.client
    .select()
    .from(fieldGroups)
    .where(and(eq(fieldGroups.status, "publish"), eq(fieldGroups.active, true)))
    .orderBy(asc(fieldGroups.menuOrder), asc(fieldGroups.title))
  return rows
    .map(viewOf)
    .filter((group) => matchLocation(group.location, { ...context, postType: collectionSlug }))
    .map((group) => ({ key: group.key, title: group.title, settings: group.settings }))
}
