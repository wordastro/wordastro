// Definition interpreter: fixed step types only, hard limits, and no `eval` (docs/10 provider.md §3.1).
import { definitionRecords, nowIso, options as optionsTable, ulid } from "@wa/db"
import type { Platform } from "@wa/platform"
import { and, desc, eq } from "drizzle-orm"
import { providerRegistryFor } from "../providers/registry.ts"
import { ServiceError } from "../services/context.ts"
import { triggerDefinitionFlows } from "./flow-trigger.ts"
import { actionAccess, type DefinitionBody, type DefinitionStep } from "./schema.ts"
import { resolveTemplate } from "./template.ts"
import { parseCollectionInput } from "./validation.ts"

export { resolveTemplate } from "./template.ts"

export const MAX_DEFINITION_STEPS = 200
export const MAX_DEFINITION_QUERIES = 20

export interface DefinitionRunOptions {
  pluginId: string
  waitUntil?: (promise: Promise<unknown>) => void
  user?: { id: string; email: string; name: string } | null
}

export interface DefinitionRunResult {
  response: unknown
  events: string[]
}

const limitError = (message: string) => new ServiceError(422, "DEFINITION_STEP_LIMIT", message)

async function adminEmail(platform: Platform, countQuery: () => void): Promise<string | null> {
  countQuery()
  const [row] = await platform.db.client
    .select({ value: optionsTable.value })
    .from(optionsTable)
    .where(eq(optionsTable.key, "site:admin_email"))
    .limit(1)
  return typeof row?.value === "string" && row.value.trim() ? row.value.trim() : null
}

const stripHeaderBreaks = (value: unknown): unknown =>
  typeof value === "string" ? value.replace(/[\r\n]+/g, " ") : value

/** Runs one action from a definition body against the bound platform (docs/10 §3.1). */
export async function runDefinitionAction(
  platform: Platform,
  body: DefinitionBody,
  actionName: string,
  input: Record<string, unknown>,
  options: DefinitionRunOptions,
): Promise<DefinitionRunResult> {
  const action = body.actions[actionName]
  if (!action) throw new ServiceError(404, "NOT_FOUND", `Action not found: ${actionName}`)

  const memberOnly = actionAccess(action) === "member"
  if (memberOnly && !options.user) {
    throw new ServiceError(401, "AUTH_REQUIRED", "Sign in required")
  }
  const data: Record<string, unknown> = { input: { ...input }, results: [] as unknown[] }
  if (memberOnly && options.user) {
    data.user = { id: options.user.id, email: options.user.email, name: options.user.name }
  }
  const events: string[] = []
  const db = platform.db.client
  let steps = 0
  let queries = 0
  let resultIndex = 0
  let response: unknown = null
  const pendingInserts: (typeof definitionRecords.$inferInsert)[] = []
  const binding = providerRegistryFor(platform).bind(platform)

  const countQuery = () => {
    queries += 1
    if (queries > MAX_DEFINITION_QUERIES) {
      throw limitError(`Definition query limit exceeded (${MAX_DEFINITION_QUERIES})`)
    }
  }

  for (const step of action.steps) {
    steps += 1
    if (steps > MAX_DEFINITION_STEPS) {
      throw limitError(`Definition step limit exceeded (${MAX_DEFINITION_STEPS})`)
    }
    await executeStep(step)
  }
  // Writes happen only after every step succeeds, so a failed call stores nothing.
  for (const row of pendingInserts) await db.insert(definitionRecords).values(row)
  const lastInserted = pendingInserts[pendingInserts.length - 1]
  await triggerDefinitionFlows({
    platform,
    body,
    events,
    input,
    record: lastInserted?.id ? { id: lastInserted.id, data: lastInserted.data } : null,
    waitUntil: options.waitUntil,
  })

  async function executeStep(step: DefinitionStep): Promise<void> {
    if ("validate" in step) {
      data.input = parseCollectionInput(body, step.validate, data.input)
      return
    }
    if ("insert" in step) {
      const value = resolveTemplate(step.data, data)
      countQuery()
      // Buffered until action success; a later `query` step does not see it yet.
      pendingInserts.push({
        id: ulid(),
        pluginId: options.pluginId,
        collection: step.insert,
        data: value,
        userId: options.user?.id ?? null,
        createdAt: nowIso(),
      })
      return
    }
    if ("query" in step) {
      countQuery()
      const rows = await db
        .select({ data: definitionRecords.data })
        .from(definitionRecords)
        .where(
          and(
            eq(definitionRecords.pluginId, options.pluginId),
            eq(definitionRecords.collection, step.query),
          ),
        )
        .orderBy(desc(definitionRecords.createdAt))
        .limit(step.limit ?? 50)
      const results = (data.results as unknown[]).concat()
      results[resultIndex] = rows.map((row) => row.data)
      resultIndex += 1
      data.results = results
      return
    }
    if ("call" in step) {
      const resolved = resolveTemplate(step.input, data) as Record<string, unknown>
      if (!resolved.to) {
        const fallback = await adminEmail(platform, countQuery)
        if (fallback) resolved.to = fallback
      }
      if (!resolved.to) {
        throw new ServiceError(500, "PROVIDER_UNAVAILABLE", "No recipient configured")
      }
      for (const key of ["subject", "replyTo", "from", "to"]) {
        if (key in resolved) resolved[key] = stripHeaderBreaks(resolved[key])
      }
      await binding.providers.email.send(
        resolved as Parameters<typeof binding.providers.email.send>[0],
      )
      return
    }
    if ("emit" in step) {
      events.push(step.emit)
      return
    }
    if ("respond" in step) {
      response = resolveTemplate(step.respond, data)
    }
  }

  return { response, events }
}
