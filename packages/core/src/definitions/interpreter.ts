// Definition interpreter: fixed step types only, hard limits, and no `eval` (docs/10 provider.md §3.1).
import { definitionRecords, nowIso, options as optionsTable, ulid } from "@wa/db"
import type { Platform } from "@wa/platform"
import { and, desc, eq } from "drizzle-orm"
import { z } from "zod"
import { resolvePath } from "../providers/flow-definition.ts"
import { providerRegistryFor } from "../providers/registry.ts"
import { ServiceError } from "../services/context.ts"
import type { DefinitionBody, DefinitionField, DefinitionStep } from "./schema.ts"

export const MAX_DEFINITION_STEPS = 200
export const MAX_DEFINITION_QUERIES = 20

export interface DefinitionRunOptions {
  pluginId: string
}

export interface DefinitionRunResult {
  response: unknown
  events: string[]
}

const limitError = (message: string) => new ServiceError(422, "DEFINITION_STEP_LIMIT", message)

/** Replaces `{{path}}` templates and exact `$.` paths without evaluating code. */
export function resolveTemplate(value: unknown, data: Record<string, unknown>): unknown {
  return resolveTemplateValue(value, data)
}

function resolveTemplateValue(value: unknown, data: Record<string, unknown>): unknown {
  if (typeof value === "string") {
    if (value.startsWith("$.")) return resolvePath(value.slice(2), data)
    if (!value.includes("{{")) return value
    return value.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_match, rawPath: string) => {
      const path = rawPath.startsWith("$.") ? rawPath.slice(2) : rawPath
      const resolved = resolvePath(path, data)
      if (resolved === undefined || resolved === null) return ""
      return typeof resolved === "string" ? resolved : JSON.stringify(resolved)
    })
  }
  if (Array.isArray(value)) return value.map((item) => resolveTemplateValue(item, data))
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        resolveTemplateValue(item, data),
      ]),
    )
  }
  return value
}

function fieldZod(field: DefinitionField): z.ZodType {
  if (field.type === "number") {
    let numberSchema = z.number()
    if (field.min !== undefined) numberSchema = numberSchema.min(field.min)
    if (field.max !== undefined) numberSchema = numberSchema.max(field.max)
    return field.required ? numberSchema : numberSchema.optional()
  }
  if (field.type === "checkbox") {
    const bool = z.boolean()
    return field.required ? bool : bool.optional()
  }
  let stringSchema = z.string()
  if (field.type === "email") {
    stringSchema = stringSchema.refine(
      (value) => z.email().safeParse(value).success,
      "Invalid email address",
    )
  } else if (field.type === "url") {
    stringSchema = stringSchema.refine((value) => z.url().safeParse(value).success, "Invalid URL")
  }
  if (field.minLength !== undefined) stringSchema = stringSchema.min(field.minLength)
  if (field.maxLength !== undefined) stringSchema = stringSchema.max(field.maxLength)
  if (field.pattern !== undefined) {
    try {
      stringSchema = stringSchema.regex(new RegExp(field.pattern))
    } catch {
      throw new ServiceError(422, "VALIDATION_ERROR", "Invalid field pattern", {
        [field.name]: "Invalid regular expression pattern",
      })
    }
  }
  if (field.options && field.options.length > 0) {
    const allowed = field.options
    stringSchema = stringSchema.refine((value) => allowed.includes(value), "Invalid option")
  }
  return field.required ? stringSchema : stringSchema.optional()
}

function collectionSchema(fields: DefinitionField[]): z.ZodObject<Record<string, z.ZodType>> {
  const visible = fields.filter((field) => field.hidden !== true)
  return z.object(Object.fromEntries(visible.map((field) => [field.name, fieldZod(field)])))
}

function parseCollectionInput(
  body: DefinitionBody,
  collectionName: string,
  input: unknown,
): Record<string, unknown> {
  const collection = body.collections[collectionName]
  if (!collection) {
    throw new ServiceError(422, "VALIDATION_ERROR", `Unknown collection: ${collectionName}`, {
      validate: `Unknown collection: ${collectionName}`,
    })
  }
  const fields = collection.hidden ? [] : collection.fields
  const parsed = collectionSchema(fields).safeParse(input ?? {})
  if (!parsed.success) {
    const fields: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      fields[issue.path.map(String).join(".") || "_"] = issue.message
    }
    throw new ServiceError(422, "VALIDATION_ERROR", "Invalid input", fields)
  }
  return parsed.data
}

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

  const data: Record<string, unknown> = { input: { ...input }, results: [] as unknown[] }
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
