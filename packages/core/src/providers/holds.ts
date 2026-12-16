// Timed provider holds; overlap prevention is one conditional insert (docs/10 provider.md §10).
import { providerHolds, ulid } from "@wa/db"
import type { WaDatabaseClient } from "@wa/platform"
import { eq, lte, sql } from "drizzle-orm"
import { ProviderError } from "../contracts/types.ts"

export interface AcquireHoldInput {
  contract: string
  resourceKey: string
  startsAt: string
  endsAt: string
  ttlMinutes?: number
  ref: string
  flowId?: string
}

type IdRow = { id?: string }

/** Atomically inserts a hold when no active overlapping hold exists for the resource. */
export async function acquireHold(db: WaDatabaseClient, input: AcquireHoldInput): Promise<string> {
  const id = ulid()
  const now = new Date()
  const nowText = now.toISOString()
  const ttlMinutes = input.ttlMinutes ?? 15
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60_000).toISOString()
  const rows = await db.all<IdRow>(sql`
    INSERT INTO provider_holds
      (id, contract, resource_key, starts_at, ends_at, expires_at, ref, flow_id, created_at)
    SELECT ${id}, ${input.contract}, ${input.resourceKey}, ${input.startsAt}, ${input.endsAt},
      ${expiresAt}, ${input.ref}, ${input.flowId ?? null}, ${nowText}
    WHERE NOT EXISTS (
      SELECT 1 FROM provider_holds
      WHERE contract = ${input.contract}
        AND resource_key = ${input.resourceKey}
        AND expires_at > ${nowText}
        AND starts_at < ${input.endsAt}
        AND ends_at > ${input.startsAt}
    )
    RETURNING id
  `)
  const inserted = (Array.isArray(rows) ? rows : []).map((row) =>
    Array.isArray(row) ? row[0] : row.id,
  )[0]
  if (!inserted) {
    throw new ProviderError(
      "PROVIDER_HOLD_CONFLICT",
      `Hold conflict for ${input.contract}:${input.resourceKey}`,
    )
  }
  return id
}

/** Removes one hold by id. */
export async function releaseHold(db: WaDatabaseClient, id: string): Promise<void> {
  await db.delete(providerHolds).where(eq(providerHolds.id, id))
}

/** Deletes holds whose expiry is at or before `now`. */
export async function purgeExpiredHolds(db: WaDatabaseClient, now: Date): Promise<void> {
  await db.delete(providerHolds).where(lte(providerHolds.expiresAt, now.toISOString()))
}
