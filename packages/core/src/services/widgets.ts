// Widget areas and their single-block widgets (docs/18 §4, §6).
import type { BlockNode } from "@wa/blocks"
import { nowIso, ulid, widgetAreas, widgets } from "@wa/db"
import type { Database } from "@wa/platform"
import { and, asc, eq, sql } from "drizzle-orm"
import { z } from "zod"
import { msg } from "../msg.ts"
import {
  invalidate,
  notFound,
  parseInput,
  requireCan,
  type ServiceContext,
  ServiceError,
} from "./context.ts"
import { checkDesign } from "./site-design.ts"
import { ACTIVE_THEME, ACTIVE_THEME_MANIFEST, type ThemeWidgetArea } from "./theme-manifest.ts"

export const WIDGET_CAPABILITY = "widgets:manage"
export const INACTIVE_AREA = "_inactive"
export const widgetsCacheTag = (name: string) => `wa:widgets:${name}`

export const widgetAreaSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z][a-z0-9-]*$/)
    .max(64),
})
const areaName = z
  .string()
  .regex(/^[a-z_][a-z0-9-]*$/)
  .max(64)
const areaParamSchema = z.object({
  name: areaName,
})

export { areaParamSchema }

export const widgetAreaPutSchema = z.object({
  widgets: z.array(z.unknown()).max(100),
})
export type WidgetAreaPutInput = z.input<typeof widgetAreaPutSchema>

/** Bulk PUT: every submitted area needs its current revision (docs/18 §6.3). */
export const widgetAreasPutSchema = z
  .object({
    areas: z.record(areaName, z.array(z.unknown()).max(100)),
    revisions: z.record(areaName, z.number().int().min(1)),
  })
  .superRefine((value, ctx) => {
    const areaKeys = new Set(Object.keys(value.areas))
    const revisionKeys = new Set(Object.keys(value.revisions))
    for (const name of areaKeys) {
      if (!revisionKeys.has(name)) {
        ctx.addIssue({
          code: "custom",
          path: ["revisions", name],
          message: msg("A revision is required for every widget area"),
        })
      }
    }
    for (const name of revisionKeys) {
      if (!areaKeys.has(name)) {
        ctx.addIssue({
          code: "custom",
          path: ["areas", name],
          message: msg("Widgets are required for every revision"),
        })
      }
    }
  })
export type WidgetAreasPutInput = z.input<typeof widgetAreasPutSchema>

export interface WidgetView {
  id: string
  area: string
  sortOrder: number
  kind: string
  title: string | null
  content: BlockNode | null
  menuName: string | null
  componentId: string | null
  props: Record<string, unknown> | null
  updatedBy: string | null
  createdAt: string
  updatedAt: string
}

export interface WidgetAreaView {
  name: string
  label: string
  description: string | null
  theme: string | null
  sortOrder: number
  revision: number
  widgets: WidgetView[]
}

type BatchClient = { batch(items: readonly unknown[]): Promise<unknown[]> }

function viewOfWidget(row: typeof widgets.$inferSelect): WidgetView {
  const content =
    row.content && typeof row.content === "object" && !Array.isArray(row.content)
      ? (row.content as BlockNode)
      : null
  return {
    id: row.id,
    area: row.area,
    sortOrder: row.sortOrder,
    kind: row.kind,
    title: row.title,
    content,
    menuName: row.menuName,
    componentId: row.componentId,
    props: row.props ?? null,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function areaViewOf(area: typeof widgetAreas.$inferSelect, rows: WidgetView[]): WidgetAreaView {
  return {
    name: area.name,
    label: area.label,
    description: area.description,
    theme: area.theme,
    sortOrder: area.sortOrder,
    revision: area.revision,
    widgets: rows,
  }
}

/** Ensures the theme's declared areas exist and undelcared ones moved to `_inactive` (docs/18 §4). */
export async function syncWidgetAreas(
  ctx: ServiceContext,
  declared: readonly ThemeWidgetArea[] = ACTIVE_THEME_MANIFEST.widgetAreas ?? [],
): Promise<void> {
  const db = ctx.platform.db.client
  const now = nowIso()
  const existing = await db.select().from(widgetAreas)
  const byName = new Map(existing.map((row) => [row.name, row]))
  const writes: unknown[] = []
  const tags: string[] = []

  if (!byName.has(INACTIVE_AREA)) {
    // Real row kept only so `widgets.area` FK has a target (docs/18 §4: `_inactive` is not an area).
    writes.push(
      db.insert(widgetAreas).values({
        name: INACTIVE_AREA,
        label: "Inactive widgets",
        description: null,
        theme: null,
        sortOrder: 9999,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      }),
    )
  }

  for (const [index, item] of declared.entries()) {
    const current = byName.get(item.id)
    if (!current) {
      writes.push(
        db.insert(widgetAreas).values({
          name: item.id,
          label: item.label,
          description: item.description ?? null,
          theme: ACTIVE_THEME,
          sortOrder: index,
          revision: 1,
          createdAt: now,
          updatedAt: now,
        }),
      )
      tags.push(widgetsCacheTag(item.id))
    } else if (
      current.label !== item.label ||
      current.description !== (item.description ?? null) ||
      current.theme !== ACTIVE_THEME ||
      current.sortOrder !== index
    ) {
      writes.push(
        db
          .update(widgetAreas)
          .set({
            label: item.label,
            description: item.description ?? null,
            theme: ACTIVE_THEME,
            sortOrder: index,
            updatedAt: now,
          })
          .where(eq(widgetAreas.name, item.id)),
      )
    }
  }

  const declaredIds = new Set(declared.map((item) => item.id))
  for (const area of existing) {
    if (area.name === INACTIVE_AREA || declaredIds.has(area.name)) continue
    writes.push(
      db
        .update(widgets)
        .set({ area: INACTIVE_AREA, updatedAt: now })
        .where(eq(widgets.area, area.name)),
    )
    writes.push(db.delete(widgetAreas).where(eq(widgetAreas.name, area.name)))
    tags.push(widgetsCacheTag(area.name), widgetsCacheTag(INACTIVE_AREA))
  }

  if (writes.length > 0) {
    await (db as unknown as BatchClient).batch(writes)
    if (tags.length > 0) await invalidate(ctx, [...new Set(tags)])
  }
}

async function loadAreaData(ctx: ServiceContext, name: string): Promise<WidgetAreaView> {
  const db = ctx.platform.db.client
  const [area] = await db.select().from(widgetAreas).where(eq(widgetAreas.name, name))
  if (!area) throw notFound("Widget area")
  const rows = await db
    .select()
    .from(widgets)
    .where(eq(widgets.area, name))
    .orderBy(asc(widgets.sortOrder))
  return areaViewOf(area, rows.map(viewOfWidget))
}

/** Public/site read: never exposes the internal `_inactive` area (docs/18 §4). */
export async function getPublicWidgetArea(db: Database, name: string): Promise<WidgetAreaView> {
  if (name === INACTIVE_AREA) throw notFound("Widget area")
  const [area] = await db.client.select().from(widgetAreas).where(eq(widgetAreas.name, name))
  if (!area) throw notFound("Widget area")
  const rows = await db.client
    .select()
    .from(widgets)
    .where(eq(widgets.area, name))
    .orderBy(asc(widgets.sortOrder))
  return areaViewOf(area, rows.map(viewOfWidget))
}

export async function listWidgetAreas(ctx: ServiceContext): Promise<WidgetAreaView[]> {
  requireCan(ctx, WIDGET_CAPABILITY)
  await syncWidgetAreas(ctx)
  const db = ctx.platform.db.client
  const areas = await db
    .select()
    .from(widgetAreas)
    .orderBy(asc(widgetAreas.sortOrder), asc(widgetAreas.name))
  const rows = await db.select().from(widgets).orderBy(asc(widgets.area), asc(widgets.sortOrder))
  const byArea = new Map<string, WidgetView[]>()
  for (const row of rows) {
    const list = byArea.get(row.area) ?? []
    list.push(viewOfWidget(row))
    byArea.set(row.area, list)
  }
  return areas.map((area) => areaViewOf(area, byArea.get(area.name) ?? []))
}

export async function getWidgetArea(ctx: ServiceContext, name: string): Promise<WidgetAreaView> {
  requireCan(ctx, WIDGET_CAPABILITY)
  await syncWidgetAreas(ctx)
  return loadAreaData(ctx, name)
}

function parseRevision(ifMatch: string | undefined): number {
  const raw = ifMatch?.trim().replace(/^W\//, "").replace(/^"|"$/g, "")
  const revision = raw ? Number(raw) : Number.NaN
  if (!Number.isInteger(revision) || revision < 1) {
    throw new ServiceError(428, "PRECONDITION_REQUIRED", msg("If-Match revision is required"))
  }
  return revision
}

const conflict = () => new ServiceError(409, "CONFLICT", msg("Widgets were changed elsewhere"))

async function validateBlocks(items: readonly unknown[], db: Database): Promise<BlockNode[]> {
  const blocks: BlockNode[] = []
  for (const item of items) {
    const checked = await checkDesign([item], db)
    blocks.push(checked[0] as BlockNode)
  }
  return blocks
}

function widgetRows(
  name: string,
  blocks: BlockNode[],
  user: { id: string },
  now: string,
): (typeof widgets.$inferInsert)[] {
  return blocks.map((block, index) => ({
    id: ulid(),
    area: name,
    sortOrder: index,
    kind: "blocks",
    title: null,
    content: block,
    menuName: null,
    componentId: null,
    props: null,
    updatedBy: user.id,
    createdAt: now,
    updatedAt: now,
  }))
}

/**
 * Bumps one area's revision only if it is still `revision`. The conditional
 * UPDATE is the linearization point: a loser bumps nothing and writes no widgets.
 */
function bumpArea(
  db: ServiceContext["platform"]["db"]["client"],
  name: string,
  revision: number,
  now: string,
) {
  return db
    .update(widgetAreas)
    .set({ revision: sql`${widgetAreas.revision} + 1`, updatedAt: now })
    .where(and(eq(widgetAreas.name, name), eq(widgetAreas.revision, revision)))
    .returning()
}

/** Replaces one area's widget list atomically; stale `If-Match` revision is 409 (docs/18 §6.3). */
export async function replaceWidgetArea(
  ctx: ServiceContext,
  name: string,
  input: WidgetAreaPutInput,
  ifMatch: string | undefined,
): Promise<WidgetAreaView> {
  const user = requireCan(ctx, WIDGET_CAPABILITY)
  await syncWidgetAreas(ctx)
  const data = parseInput(widgetAreaPutSchema, input)
  const revision = parseRevision(ifMatch)
  const db = ctx.platform.db.client
  const [area] = await db.select().from(widgetAreas).where(eq(widgetAreas.name, name))
  if (!area) throw notFound("Widget area")

  const blocks = await validateBlocks(data.widgets, ctx.platform.db)
  const now = nowIso()
  // Bump before writing widgets: if another PUT won the race this returns no row and nothing is written.
  const [bumped] = await bumpArea(db, name, revision, now)
  if (!bumped) throw conflict()
  const rows = widgetRows(name, blocks, user, now)
  await (db as unknown as BatchClient).batch([
    db.delete(widgets).where(eq(widgets.area, name)),
    ...(rows.length > 0 ? [db.insert(widgets).values(rows)] : []),
  ])
  await invalidate(ctx, [widgetsCacheTag(name)])
  return loadAreaData(ctx, name)
}

/** Atomic bulk PUT: one stale area rejects the whole save with its server revisions (docs/18 §6.3). */
export async function replaceWidgetAreas(
  ctx: ServiceContext,
  input: WidgetAreasPutInput,
): Promise<WidgetAreaView[]> {
  const user = requireCan(ctx, WIDGET_CAPABILITY)
  await syncWidgetAreas(ctx)
  const data = parseInput(widgetAreasPutSchema, input)
  const db = ctx.platform.db.client
  const entries = Object.entries(data.areas)
  const current = await db.select().from(widgetAreas)
  const byName = new Map(current.map((row) => [row.name, row]))

  const serverRevisions = (rows: readonly (typeof widgetAreas.$inferSelect)[]) => {
    const map = new Map(rows.map((row) => [row.name, row.revision]))
    return Object.fromEntries(
      Object.keys(data.revisions).map((name) => [name, String(map.get(name) ?? 0)]),
    )
  }
  for (const name of Object.keys(data.revisions)) {
    if (!byName.has(name)) {
      throw new ServiceError(422, "VALIDATION_ERROR", msg("Invalid request"), {
        [`areas.${name}`]: msg("Unknown widget area"),
      })
    }
  }
  if (
    Object.entries(data.revisions).some(
      ([name, revision]) => byName.get(name)?.revision !== revision,
    )
  ) {
    throw new ServiceError(
      409,
      "CONFLICT",
      msg("Widgets were changed elsewhere"),
      serverRevisions(current),
    )
  }
  const checked = await Promise.all(
    entries.map(
      async ([name, items]) => [name, await validateBlocks(items, ctx.platform.db)] as const,
    ),
  )
  const now = nowIso()

  // All conditional bumps run first in one batch. A loser (stale revision) exits with 409 and
  // the winners' bumps are rolled back, so neither revisions nor widgets change.
  const bumps = await (db as unknown as BatchClient).batch(
    entries.map(([name]) => bumpArea(db, name, data.revisions[name] as number, now)),
  )
  const lost = entries.some((_, index) => (bumps[index] as unknown[] | undefined)?.length !== 1)
  if (lost) {
    const rollbacks = entries.flatMap(([name], index) => {
      if ((bumps[index] as unknown[] | undefined)?.length !== 1) return []
      const prior = byName.get(name)
      return [
        db
          .update(widgetAreas)
          .set({ revision: prior?.revision ?? 1, updatedAt: prior?.updatedAt ?? now })
          .where(
            and(
              eq(widgetAreas.name, name),
              eq(widgetAreas.revision, (data.revisions[name] as number) + 1),
            ),
          ),
      ]
    })
    if (rollbacks.length > 0) await (db as unknown as BatchClient).batch(rollbacks)
    const after = await db.select().from(widgetAreas)
    throw new ServiceError(
      409,
      "CONFLICT",
      msg("Widgets were changed elsewhere"),
      serverRevisions(after),
    )
  }

  const writes: unknown[] = []
  for (const [name, blocks] of checked) {
    const rows = widgetRows(name, blocks, user, now)
    writes.push(db.delete(widgets).where(eq(widgets.area, name)))
    if (rows.length > 0) writes.push(db.insert(widgets).values(rows))
  }
  if (writes.length > 0) await (db as unknown as BatchClient).batch(writes)
  await invalidate(
    ctx,
    checked.map(([name]) => widgetsCacheTag(name)),
  )
  const areas = await db
    .select()
    .from(widgetAreas)
    .orderBy(asc(widgetAreas.sortOrder), asc(widgetAreas.name))
  const rows = await db.select().from(widgets).orderBy(asc(widgets.area), asc(widgets.sortOrder))
  const byArea = new Map<string, WidgetView[]>()
  for (const row of rows) {
    const list = byArea.get(row.area) ?? []
    list.push(viewOfWidget(row))
    byArea.set(row.area, list)
  }
  return areas.map((row) => areaViewOf(row, byArea.get(row.name) ?? []))
}
