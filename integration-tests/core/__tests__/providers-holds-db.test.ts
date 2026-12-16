import { acquireHold, ProviderError, purgeExpiredHolds, releaseHold } from "@wa/core"
import { migrate, nowIso, providerHolds, ulid } from "@wa/db"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb } from "../../helpers"

const base = {
  contract: "booking@1",
  resourceKey: "car-1",
  ref: "hold-1",
}

await describeEachTarget("provider holds", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("rejects overlapping holds and accepts adjacent ranges", async () => {
    db = await open()
    await migrate(db.database)
    const client = db.database.client
    const id = await acquireHold(client, {
      ...base,
      startsAt: "2026-01-01T10:00:00.000Z",
      endsAt: "2026-01-01T12:00:00.000Z",
    })
    expect(typeof id).toBe("string")
    const error = await acquireHold(client, {
      ...base,
      startsAt: "2026-01-01T11:00:00.000Z",
      endsAt: "2026-01-01T13:00:00.000Z",
    }).catch((reason) => reason)
    expect(error).toBeInstanceOf(ProviderError)
    expect((error as ProviderError).code).toBe("PROVIDER_HOLD_CONFLICT")
    const adjacent = await acquireHold(client, {
      ...base,
      startsAt: "2026-01-01T12:00:00.000Z",
      endsAt: "2026-01-01T14:00:00.000Z",
    })
    expect(adjacent).not.toBe(id)
    await releaseHold(client, id)
    const rows = await db.all("SELECT id FROM provider_holds")
    expect(rows.map((row) => row.id)).toEqual([adjacent])
  })

  it("ignores expired holds and purges them", async () => {
    db = await open()
    await migrate(db.database)
    const client = db.database.client
    const expiredAt = "2020-01-01T00:00:00.000Z"
    const now = nowIso()
    await client.insert(providerHolds).values({
      id: ulid(),
      ...base,
      startsAt: "2026-01-01T10:00:00.000Z",
      endsAt: "2026-01-01T12:00:00.000Z",
      expiresAt: expiredAt,
      createdAt: now,
    })
    const id = await acquireHold(client, {
      ...base,
      startsAt: "2026-01-01T10:00:00.000Z",
      endsAt: "2026-01-01T12:00:00.000Z",
    })
    await purgeExpiredHolds(client, new Date("2030-01-01T00:00:00.000Z"))
    const rows = await db.all("SELECT id FROM provider_holds")
    expect(rows.map((row) => row.id)).toEqual([])
    expect(id).toBeTruthy()
  })
})
