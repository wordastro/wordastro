// Definition plugin service: versioned drafts, activation and public actions (docs/10 §3.1, §11).
import { auditLog, definitions, nowIso, ulid } from "@wa/db"
import { and, asc, eq } from "drizzle-orm"
import { z } from "zod"
import {
  notFound,
  parseInput,
  requireCan,
  type ServiceContext,
  ServiceError,
} from "../services/context.ts"
import { type DefinitionRunResult, runDefinitionAction } from "./interpreter.ts"
import { type DefinitionBody, definitionBodySchema } from "./schema.ts"

type BatchClient = { batch(items: readonly unknown[]): Promise<unknown[]> }

export interface DefinitionVersionView {
  id: string
  pluginId: string
  version: number
  status: string
  source: string
  createdBy: string | null
  createdAt: string
  body: DefinitionBody
}

export interface DefinitionPluginView {
  pluginId: string
  versions: DefinitionVersionView[]
}

const SOURCES = ["user", "ai", "mcp"] as const
type DefinitionSource = (typeof SOURCES)[number]

function view(row: {
  id: string
  pluginId: string
  version: number
  status: string
  source: string
  createdBy: string | null
  createdAt: string
  body: unknown
}): DefinitionVersionView {
  return { ...row, body: row.body as DefinitionBody }
}

/** Lists plugins and all their definition versions; admin only. */
export async function listDefinitions(ctx: ServiceContext): Promise<DefinitionPluginView[]> {
  requireCan(ctx, "settings:manage")
  const rows = await ctx.platform.db.client
    .select()
    .from(definitions)
    .orderBy(asc(definitions.pluginId), asc(definitions.version))
  const groups = new Map<string, DefinitionVersionView[]>()
  for (const row of rows) {
    const list = groups.get(row.pluginId) ?? []
    list.push(view(row))
    groups.set(row.pluginId, list)
  }
  return [...groups.entries()].map(([pluginId, versions]) => ({ pluginId, versions }))
}

interface CreateEnvelope {
  body: unknown
  source: DefinitionSource
}

function unwrapCreateInput(input: Record<string, unknown>): CreateEnvelope {
  if ("body" in input && input.body && typeof input.body === "object") {
    const source = z.enum(SOURCES).safeParse(input.source)
    return {
      body: input.body,
      source: source.success ? source.data : "user",
    }
  }
  return { body: input, source: "user" }
}

/** Creates the next draft version of a definition body; `body.id` is the plugin id. */
export async function createDefinition(
  ctx: ServiceContext,
  input: Record<string, unknown>,
): Promise<DefinitionVersionView> {
  const user = requireCan(ctx, "settings:manage")
  const { body: rawBody, source } = unwrapCreateInput(input)
  const parsed = parseInput(definitionBodySchema, rawBody)
  const db = ctx.platform.db.client
  const existing = await db
    .select({ version: definitions.version })
    .from(definitions)
    .where(eq(definitions.pluginId, parsed.id))
  const nextVersion = Math.max(0, ...existing.map((row) => row.version)) + 1
  const body: DefinitionBody = { ...parsed, version: nextVersion }
  const row = {
    id: ulid(),
    pluginId: parsed.id,
    version: nextVersion,
    body,
    status: "draft",
    source,
    createdBy: user.id,
    createdAt: nowIso(),
  }
  await db.insert(definitions).values(row)
  return { ...row, body }
}

/** Activates one version, archiving the previous active one in the same batch, plus audit. */
export async function activateDefinition(
  ctx: ServiceContext,
  pluginId: string,
  version: number,
): Promise<DefinitionVersionView> {
  const user = requireCan(ctx, "settings:manage")
  const db = ctx.platform.db.client
  const [row] = await db
    .select()
    .from(definitions)
    .where(and(eq(definitions.pluginId, pluginId), eq(definitions.version, version)))
  if (!row) throw notFound("Definition version")
  const now = nowIso()
  await (db as unknown as BatchClient).batch([
    db
      .update(definitions)
      .set({ status: "archived" })
      .where(and(eq(definitions.pluginId, pluginId), eq(definitions.status, "active"))),
    db
      .update(definitions)
      .set({ status: "active" })
      .where(and(eq(definitions.pluginId, pluginId), eq(definitions.version, version))),
    db.insert(auditLog).values({
      id: ulid(),
      actorId: user.id,
      action: "definition.activate",
      objectKind: "definition",
      objectId: `${pluginId}@${version}`,
      meta: { pluginId, version },
      at: now,
      createdAt: now,
      updatedAt: now,
    }),
  ])
  return view({ ...row, status: "active" })
}

/** Runs the active version's action; non-public or missing actions are forbidden. */
export async function runPublicDefinitionAction(
  ctx: ServiceContext,
  pluginId: string,
  actionName: string,
  input: Record<string, unknown>,
): Promise<DefinitionRunResult> {
  const db = ctx.platform.db.client
  const [row] = await db
    .select()
    .from(definitions)
    .where(and(eq(definitions.pluginId, pluginId), eq(definitions.status, "active")))
    .limit(1)
  if (!row) throw new ServiceError(403, "FORBIDDEN", "Action is not public")
  const parsed = definitionBodySchema.safeParse(row.body)
  if (!parsed.success) {
    throw new ServiceError(422, "VALIDATION_ERROR", "Invalid stored definition")
  }
  const action = parsed.data.actions[actionName]
  if (!action || action.public !== true) {
    throw new ServiceError(403, "FORBIDDEN", "Action is not public")
  }
  return runDefinitionAction(ctx.platform, parsed.data, actionName, input, { pluginId })
}
