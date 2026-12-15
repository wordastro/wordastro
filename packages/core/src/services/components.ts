// Versioned template components (docs/21 §10.2): the server re-validates pushed template
// documents (the trust boundary), stores every version with its assets and serves assets by
// `/<name>@<hash>/<path>` with immutable caching.
import { parseTemplateDocument, type TemplateDocument } from "@wa/component-template"
import {
  type Component,
  componentAssets,
  components,
  componentVersions,
  nowIso,
  ulid,
} from "@wa/db"
import type { Platform } from "@wa/platform"
import { and, asc, eq } from "drizzle-orm"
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

export const COMPONENT_CAPABILITY = "components:push"
export const COMPONENT_NAME = /^(theme|site)\/[A-Za-z][\w-]{0,62}$/
export const COMPONENT_ASSET_PATH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,159}$/
const MAX_TOTAL_ASSET_BYTES = 600 * 1024

export const componentAssetSchema = z.object({
  path: z
    .string()
    .min(1)
    .max(160)
    .regex(COMPONENT_ASSET_PATH, msg("Use a relative asset path without .."))
    .refine(
      (path) => !path.includes("..") && !path.startsWith("/"),
      msg("Use a relative asset path without .."),
    ),
  content: z.string().max(500_000),
  contentType: z
    .string()
    .max(100)
    .regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+(?:; charset=utf-8)?$/i)
    .optional(),
})

export const componentPushSchema = z.object({
  name: z.string().max(100).regex(COMPONENT_NAME, msg("Use theme/<Name> or site/<Name>.")),
  label: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  document: z.unknown(),
  assets: z.array(componentAssetSchema).max(20).optional(),
  sourceHash: z.string().trim().max(128).optional(),
  source: z.string().max(256_000).optional(),
})

export interface ComponentAssetView {
  path: string
  size: number
  contentType: string
}

export interface ComponentSummary {
  name: string
  label: string
  description: string | null
  version: number
  hash: string
  props: TemplateDocument["props"]
  slots: string[]
  assets: ComponentAssetView[]
  /** The original source is stored for the panel code editor (true when present). */
  hasSource: boolean
  updatedAt: string
}

export interface ComponentDetail extends ComponentSummary {
  document: TemplateDocument
  source: string | null
}

export interface ComponentPushResult {
  component: ComponentSummary
  unchanged: boolean
}

const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b),
    )
    return `{${entries.map(([key, inner]) => `${JSON.stringify(key)}:${canonical(inner)}`).join(",")}}`
  }
  return JSON.stringify(value ?? null)
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest("SHA-256", bytes)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

function defaultContentType(path: string): string {
  if (/\.(m?js)$/i.test(path)) return "text/javascript; charset=utf-8"
  if (/\.css$/i.test(path)) return "text/css; charset=utf-8"
  if (/\.json$/i.test(path)) return "application/json; charset=utf-8"
  return "text/plain; charset=utf-8"
}

function defaultLabel(name: string): string {
  return name.split("/").at(-1) ?? name
}

async function assetsFor(
  db: ServiceContext["platform"]["db"]["client"],
  name: string,
  version: number,
): Promise<ComponentAssetView[]> {
  const rows = await db
    .select({
      path: componentAssets.path,
      size: componentAssets.size,
      contentType: componentAssets.contentType,
    })
    .from(componentAssets)
    .where(and(eq(componentAssets.componentName, name), eq(componentAssets.version, version)))
    .orderBy(asc(componentAssets.path))
  return rows
}

function summaryOf(
  row: Component,
  assets: ComponentAssetView[],
  document: TemplateDocument,
): ComponentSummary {
  return {
    name: row.name,
    label: row.label,
    description: row.description,
    version: row.version,
    hash: row.hash,
    props: document.props,
    slots: document.slots,
    assets,
    hasSource: row.source !== null && row.source !== undefined,
    updatedAt: row.updatedAt,
  }
}

function checkedDocument(input: unknown): TemplateDocument {
  const checked = parseTemplateDocument(input)
  if (checked.ok) return checked.doc
  const fields: Record<string, string> = {}
  for (const issue of checked.issues) {
    fields[issue.path ? `document.${issue.path}` : "document"] = issue.message
  }
  throw new ServiceError(422, "VALIDATION_ERROR", msg("Invalid component template"), fields)
}

function requirePush(ctx: ServiceContext): void {
  requireCan(ctx, "themes:manage")
  requireCan(ctx, COMPONENT_CAPABILITY)
}

export async function pushComponent(
  ctx: ServiceContext,
  input: z.input<typeof componentPushSchema>,
): Promise<ComponentPushResult> {
  requirePush(ctx)
  const data = parseInput(componentPushSchema, input)
  const document = checkedDocument(data.document)
  const assets = (data.assets ?? [])
    .map((asset) => ({
      path: asset.path,
      content: asset.content,
      contentType: asset.contentType ?? defaultContentType(asset.path),
    }))
    .sort((a, b) => a.path.localeCompare(b.path))
  if (new Set(assets.map((asset) => asset.path)).size !== assets.length) {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Invalid request"), {
      assets: msg("Asset paths must be unique"),
    })
  }
  const total = assets.reduce(
    (sum, asset) => sum + new TextEncoder().encode(asset.content).length,
    0,
  )
  if (total > MAX_TOTAL_ASSET_BYTES) {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Invalid request"), {
      assets: msg("Component assets are larger than 600 kB"),
    })
  }
  const hash = (await sha256Hex(canonical({ document, assets }))).slice(0, 12)
  const db = ctx.platform.db.client
  const [existing] = await db.select().from(components).where(eq(components.name, data.name))
  if (existing?.hash === hash) {
    const current = checkedDocument(existing.document)
    const summary = summaryOf(
      existing,
      await assetsFor(db, existing.name, existing.version),
      current,
    )
    return { component: summary, unchanged: true }
  }
  const now = nowIso()
  const version = existing ? existing.version + 1 : 1
  const row: Component = {
    name: data.name,
    label: data.label ?? existing?.label ?? defaultLabel(data.name),
    description: data.description ?? existing?.description ?? null,
    version,
    hash,
    document,
    source: data.source ?? existing?.source ?? null,
    sourceHash: data.sourceHash ?? existing?.sourceHash ?? null,
    status: "active",
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }
  if (existing) {
    await db
      .update(components)
      .set({
        label: row.label,
        description: row.description,
        version: row.version,
        hash: row.hash,
        document: row.document,
        source: row.source,
        sourceHash: row.sourceHash,
        updatedAt: now,
      })
      .where(eq(components.name, row.name))
  } else {
    await db.insert(components).values(row)
  }
  await db.insert(componentVersions).values({
    id: ulid(),
    componentName: row.name,
    version,
    hash,
    document,
    source: row.source,
    sourceHash: row.sourceHash,
    createdAt: now,
  })
  for (const asset of assets) {
    await db.insert(componentAssets).values({
      id: ulid(),
      componentName: row.name,
      version,
      path: asset.path,
      contentType: asset.contentType,
      content: asset.content,
      size: new TextEncoder().encode(asset.content).length,
      createdAt: now,
    })
  }
  await invalidate(ctx, ["wa:components"])
  return {
    component: summaryOf(
      row,
      assets.map((asset) => ({
        path: asset.path,
        size: new TextEncoder().encode(asset.content).length,
        contentType: asset.contentType,
      })),
      document,
    ),
    unchanged: false,
  }
}

export async function listComponents(ctx: ServiceContext): Promise<ComponentSummary[]> {
  requirePush(ctx)
  const db = ctx.platform.db.client
  const rows = await db.select().from(components).orderBy(asc(components.name))
  const out: ComponentSummary[] = []
  for (const row of rows) {
    const document = checkedDocument(row.document)
    out.push(summaryOf(row, await assetsFor(db, row.name, row.version), document))
  }
  return out
}

export async function getComponent(ctx: ServiceContext, name: string): Promise<ComponentDetail> {
  requirePush(ctx)
  if (!COMPONENT_NAME.test(name)) throw notFound("Component")
  const db = ctx.platform.db.client
  const [row] = await db.select().from(components).where(eq(components.name, name))
  if (!row) throw notFound("Component")
  const document = checkedDocument(row.document)
  return {
    ...summaryOf(row, await assetsFor(db, row.name, row.version), document),
    document,
    source: row.source ?? null,
  }
}

export interface ActiveComponent {
  name: string
  label: string
  description: string | null
  version: number
  hash: string
  document: TemplateDocument
  assets: ComponentAssetView[]
  hasSource: boolean
}

/** Active template components for runtime rendering and design validation (no auth check). */
export async function loadActiveComponents(
  db: Platform["db"]["client"],
): Promise<ActiveComponent[]> {
  const rows = await db
    .select()
    .from(components)
    .where(eq(components.status, "active"))
    .orderBy(asc(components.name))
  const out: ActiveComponent[] = []
  for (const row of rows) {
    const checked = parseTemplateDocument(row.document)
    if (!checked.ok) continue
    out.push({
      name: row.name,
      label: row.label,
      description: row.description,
      version: row.version,
      hash: row.hash,
      document: checked.doc,
      assets: await assetsFor(db, row.name, row.version),
      hasSource: row.source !== null && row.source !== undefined,
    })
  }
  return out
}

/** Runtime lookup for the block renderer; returns null when the component is missing. */
export async function loadComponent(
  db: Platform["db"]["client"],
  name: string,
): Promise<{ name: string; version: number; hash: string; document: TemplateDocument } | null> {
  if (!COMPONENT_NAME.test(name)) return null
  const [row] = await db
    .select()
    .from(components)
    .where(and(eq(components.name, name), eq(components.status, "active")))
  if (!row) return null
  const checked = parseTemplateDocument(row.document)
  if (!checked.ok) return null
  return { name: row.name, version: row.version, hash: row.hash, document: checked.doc }
}

/** Serves `/_wa/c/<name>@<hash>/<path>` from the immutable versioned asset table. */
export async function serveComponentAsset(platform: Platform, file: string): Promise<Response> {
  const match = /^((?:theme|site)\/[A-Za-z][\w-]{0,62})@([0-9a-f]{12})\/(.+)$/.exec(file)
  if (!match) return new Response("Not found", { status: 404 })
  const [, name = "", hash = "", path = ""] = match
  if (!COMPONENT_ASSET_PATH.test(path) || path.includes("..")) {
    return new Response("Not found", { status: 404 })
  }
  const [row] = await platform.db.client
    .select({
      content: componentAssets.content,
      contentType: componentAssets.contentType,
      size: componentAssets.size,
    })
    .from(componentAssets)
    .innerJoin(
      componentVersions,
      and(
        eq(componentVersions.componentName, componentAssets.componentName),
        eq(componentVersions.version, componentAssets.version),
      ),
    )
    .where(
      and(
        eq(componentAssets.componentName, name),
        eq(componentVersions.hash, hash),
        eq(componentAssets.path, path),
      ),
    )
  if (!row) return new Response("Not found", { status: 404 })
  return new Response(row.content, {
    headers: {
      "content-type": row.contentType,
      "content-length": String(row.size),
      "x-content-type-options": "nosniff",
      "cache-control": "public, max-age=31536000, immutable",
    },
  })
}
