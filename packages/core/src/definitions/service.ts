// Definition plugin service: versioned drafts, activation and public actions (docs/10 §3.1, §11).
import { auditLog, definitions, nowIso, ulid } from "@wa/db"
import { and, asc, eq } from "drizzle-orm"
import { z } from "zod"
import { proposeChangeset } from "../changesets/service.ts"
import {
  notFound,
  parseInput,
  requireCan,
  type ServiceContext,
  ServiceError,
} from "../services/context.ts"
import { type DefinitionRunResult, runDefinitionAction } from "./interpreter.ts"
import { actionAccess, type DefinitionBody, definitionBodySchema } from "./schema.ts"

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

/** Proposes a definition changeset; POST /definitions returns both the changeset and draft. */
export async function createDefinition(
  ctx: ServiceContext,
  input: Record<string, unknown>,
): Promise<{
  changeset: Awaited<ReturnType<typeof proposeChangeset>>["changeset"]
  definition: DefinitionVersionView
}> {
  const { body, source } = unwrapCreateInput(input)
  const result = await proposeChangeset(ctx, {
    kind: "definition",
    payload: body,
    source,
  })
  const definition = result.definition as DefinitionVersionView
  return { changeset: result.changeset, definition }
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
  options: { form?: boolean } = {},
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
  if (!action) throw new ServiceError(403, "FORBIDDEN", "Action is not public")
  const access = actionAccess(action)
  if (access === "admin") throw new ServiceError(403, "FORBIDDEN", "Action is not public")
  if (access === "member" && !ctx.user) {
    throw new ServiceError(401, "AUTH_REQUIRED", "Sign in required")
  }
  const actionInput = options.form ? formInput(parsed.data, input) : input
  return runDefinitionAction(ctx.platform, parsed.data, actionName, actionInput, {
    pluginId,
    waitUntil: ctx.waitUntil,
    user: ctx.user
      ? { id: ctx.user.id, email: ctx.user.email ?? "", name: ctx.user.name ?? "" }
      : null,
  })
}

function formInput(body: DefinitionBody, input: Record<string, unknown>): Record<string, unknown> {
  const types = new Map<string, string>()
  for (const collection of Object.values(body.collections)) {
    for (const field of collection.fields) types.set(field.name, field.type)
  }
  return Object.fromEntries(
    Object.entries(input).map(([name, value]) => {
      const type = types.get(name)
      if (type === "checkbox" && value === "on") return [name, true]
      if (type === "number" && typeof value === "string") {
        return [name, value.trim() === "" ? undefined : Number(value)]
      }
      return [name, value]
    }),
  )
}
