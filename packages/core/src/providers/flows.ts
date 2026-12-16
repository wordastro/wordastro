// Multi-step provider flows over the jobs outbox (docs/10 provider.md §10).
import { jobs, nowIso, providerFlows } from "@wa/db"
import type { Platform, WaDatabaseClient } from "@wa/platform"
import { eq } from "drizzle-orm"
import { ProviderError } from "../contracts/types.ts"
import {
  type FlowCall,
  type FlowDefinition,
  flowDefinitionSchema,
  parseFlowCall,
  resolveFlowInput,
} from "./flow-definition.ts"
import { providerJobRow } from "./outbox.ts"

export {
  type FlowCall,
  type FlowDefinition,
  flowDefinitionSchema,
  parseFlowCall,
  resolveFlowInput,
  resolvePath,
} from "./flow-definition.ts"

type BatchClient = { batch(items: readonly unknown[]): Promise<unknown[]> }

async function runBatch(db: WaDatabaseClient, items: readonly unknown[]): Promise<void> {
  if (items.length === 0) return
  await (db as unknown as BatchClient).batch(items)
}

function dataRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? { ...(value as Record<string, unknown>) } : {}
}

function resultsRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? { ...(value as Record<string, unknown>) } : {}
}

function parseKey(key: string | null): { kind: "step" | "compensation"; index: number } | null {
  if (!key) return null
  const at = key.lastIndexOf(":")
  if (at < 0) return null
  const suffix = key.slice(at + 1)
  const compensation = /^c(\d+)$/.exec(suffix)
  if (compensation) return { kind: "compensation", index: Number(compensation[1]) }
  if (/^\d+$/.test(suffix)) return { kind: "step", index: Number(suffix) }
  return null
}

function callOf(value: string): FlowCall {
  const parsed = parseFlowCall(value)
  if (!parsed)
    throw new ProviderError("CONTRACT_VERSION_UNSUPPORTED", `Invalid flow call: ${value}`)
  return parsed
}

function insertFlowJob(
  db: WaDatabaseClient,
  call: FlowCall,
  input: unknown,
  idempotencyKey: string,
  flowId: string,
) {
  const row = providerJobRow({
    ref: call.ref,
    op: call.op,
    input,
    idempotencyKey,
    flowId,
  })
  return db.insert(jobs).values(row).onConflictDoNothing()
}

/** Starts a flow once per event id: inserts the flow row and step 0 job in one batch. */
export async function startFlow(
  platform: Platform,
  definition: FlowDefinition,
  data: Record<string, unknown>,
  eventId: string,
): Promise<typeof providerFlows.$inferSelect> {
  const def = flowDefinitionSchema.parse(definition)
  const db = platform.db.client
  const flowId = `${def.flow}:${eventId}`
  const stored = { ...data, def, eventId, results: {} }
  const first = def.steps[0]
  if (!first) throw new ProviderError("DEFINITION_STEP_LIMIT", "Flow has no steps")
  const now = nowIso()
  const flowWrite = db
    .insert(providerFlows)
    .values({
      id: flowId,
      flow: def.flow,
      triggerEvent: def.on,
      step: 0,
      status: "running",
      data: stored,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
  const jobWrite = insertFlowJob(
    db,
    callOf(first.call),
    resolveFlowInput(first.input, stored),
    `${flowId}:0`,
    flowId,
  )
  await runBatch(db, [flowWrite, jobWrite])
  const [existing] = await db
    .select()
    .from(providerFlows)
    .where(eq(providerFlows.id, flowId))
    .limit(1)
  if (!existing) throw new ProviderError("PROVIDER_UNAVAILABLE", `Flow was not stored: ${flowId}`)
  return existing
}

/** Merges a finished flow job result; advances to the next step, compensates, or finishes. */
export async function onFlowJobDone(
  platform: Platform,
  row: typeof jobs.$inferSelect,
  result: unknown,
  nowText: string,
): Promise<void> {
  if (!row.flowId) return
  const key = parseKey(row.idempotencyKey)
  if (!key) return
  const db = platform.db.client
  const [flow] = await db
    .select()
    .from(providerFlows)
    .where(eq(providerFlows.id, row.flowId))
    .limit(1)
  if (!flow) return
  const data = dataRecord(flow.data)
  if (key.kind === "compensation") {
    const compensations = { ...resultsRecord(data.compensations), [String(key.index)]: result }
    const pending = (
      Array.isArray(data.pendingCompensations) ? data.pendingCompensations : []
    ).filter((index) => index !== key.index)
    const status = pending.length === 0 ? "failed" : flow.status
    await db
      .update(providerFlows)
      .set({
        status,
        data: { ...data, compensations, pendingCompensations: pending },
        updatedAt: nowText,
      })
      .where(eq(providerFlows.id, flow.id))
    return
  }

  const def = flowDefinitionSchema.parse(data.def)
  const results = { ...resultsRecord(data.results), [String(key.index)]: result }
  const nextStep = key.index + 1
  const nextDefinition = def.steps[nextStep]
  if (!nextDefinition) {
    await db
      .update(providerFlows)
      .set({ step: key.index, status: "done", data: { ...data, results }, updatedAt: nowText })
      .where(eq(providerFlows.id, flow.id))
    return
  }
  const nextData = { ...data, results }
  const writes = [
    db
      .update(providerFlows)
      .set({ step: nextStep, data: nextData, updatedAt: nowText })
      .where(eq(providerFlows.id, flow.id)),
    insertFlowJob(
      db,
      callOf(nextDefinition.call),
      resolveFlowInput(nextDefinition.input, nextData),
      `${flow.id}:${nextStep}`,
      flow.id,
    ),
  ]
  await runBatch(db, writes)
}

/** Final job failure: starts reverse-order compensation or flags a failed compensation. */
export async function onFlowJobFailed(
  platform: Platform,
  row: typeof jobs.$inferSelect,
  nowText: string,
): Promise<void> {
  if (!row.flowId) return
  const key = parseKey(row.idempotencyKey)
  if (!key) return
  const db = platform.db.client
  const [flow] = await db
    .select()
    .from(providerFlows)
    .where(eq(providerFlows.id, row.flowId))
    .limit(1)
  if (!flow) return
  if (key.kind === "compensation") {
    await db
      .update(providerFlows)
      .set({ status: "needs_attention", updatedAt: nowText })
      .where(eq(providerFlows.id, flow.id))
    return
  }
  const data = dataRecord(flow.data)
  const def = flowDefinitionSchema.parse(data.def)
  const results = resultsRecord(data.results)
  const completed = Object.keys(results)
    .map(Number)
    .filter((index) => Number.isInteger(index) && index < key.index)
    .sort((left, right) => right - left)
    .filter((index) => typeof def.steps[index]?.compensate === "string")
  if (completed.length === 0) {
    await db
      .update(providerFlows)
      .set({ status: "failed", updatedAt: nowText })
      .where(eq(providerFlows.id, flow.id))
    return
  }
  const pending = [...completed].sort((left, right) => left - right)
  const writes: unknown[] = [
    db
      .update(providerFlows)
      .set({
        status: "compensating",
        data: { ...data, pendingCompensations: pending },
        updatedAt: nowText,
      })
      .where(eq(providerFlows.id, flow.id)),
  ]
  for (const index of completed) {
    const step = def.steps[index]
    if (!step?.compensate) continue
    writes.push(
      insertFlowJob(
        db,
        callOf(step.compensate),
        { step: index, result: results[String(index)] },
        `${flow.id}:c${index}`,
        flow.id,
      ),
    )
  }
  await runBatch(db, writes)
}
