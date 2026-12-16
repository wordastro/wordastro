// Starts flows declared by the active definition for each emitted event (docs/10 provider.md §10).
import { jobs, ulid } from "@wa/db"
import type { Platform } from "@wa/platform"
import { eq } from "drizzle-orm"
import { startFlow } from "../providers/flows.ts"
import { dispatchSoon } from "../providers/outbox.ts"
import type { DefinitionBody } from "./schema.ts"

export interface DefinitionFlowTrigger {
  platform: Platform
  body: DefinitionBody
  events: readonly string[]
  input: Record<string, unknown>
  record: { id: string; data: unknown } | null
  waitUntil?: (promise: Promise<unknown>) => void
}

/** Starts matching definition flows; a failed start is logged and never fails the action. */
export async function triggerDefinitionFlows(trigger: DefinitionFlowTrigger): Promise<void> {
  const flows = trigger.body.flows
  if (!flows || flows.length === 0 || trigger.events.length === 0) return
  const eventId = trigger.record?.id ?? ulid()
  const data = {
    input: trigger.input,
    record: trigger.record?.data ?? null,
    recordId: trigger.record?.id ?? null,
  }
  for (const event of trigger.events) {
    for (const flow of flows) {
      if (flow.on !== event) continue
      try {
        const started = await startFlow(trigger.platform, flow, data, eventId)
        if (!trigger.waitUntil) continue
        const [job] = await trigger.platform.db.client
          .select({ id: jobs.id })
          .from(jobs)
          .where(eq(jobs.flowId, started.id))
          .limit(1)
        if (job) dispatchSoon(trigger.platform, job.id, trigger.waitUntil)
      } catch (error) {
        console.error(
          `Definition flow failed to start: ${flow.flow}`,
          error instanceof Error ? error.message : String(error),
        )
      }
    }
  }
}
