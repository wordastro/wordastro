import {
  drainOutbox,
  enqueueProviderCall,
  providerRegistryFor,
  registerProviderOutbox,
} from "@wa/core"
import { migrate, options } from "@wa/db"
import { createCloudflareScheduler } from "@wa/platform/cloudflare"
import { afterEach, expect, it } from "vitest"
import {
  call,
  describeEachTarget,
  insertRows,
  json,
  openAuthApp,
  openRegistration,
  signUp,
  type TestDb,
  testPlatform,
} from "../../helpers"

const mail = { to: "a@example.com", subject: "Outbox" }
const future = () => new Date(Date.now() + 1000)

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string }
}

await describeEachTarget("provider outbox", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("enqueues the same idempotency key once", async () => {
    db = await open()
    await migrate(db.database)
    const client = db.database.client
    const input = { ref: "email@1", op: "send", input: mail, idempotencyKey: "key-1" }
    const first = await enqueueProviderCall(client, input)
    const second = await enqueueProviderCall(client, { ...input, idempotencyKey: "key-1" })
    expect(second).toBe(first)
    const rows = await db.all("SELECT id, hook, status FROM jobs")
    expect(rows).toEqual([{ id: first, hook: "provider:email@1.send", status: "queued" }])
  })

  it("registers the provider-outbox cron job and drains a due job on tick", async () => {
    db = await open()
    await migrate(db.database)
    const base = testPlatform(db)
    const { scheduler } = createCloudflareScheduler()
    const platform = {
      ...base.platform,
      scheduler,
      features: { ...base.platform.features, scheduler: true },
    }
    providerRegistryFor(platform).register("email@1", "fake", {
      async send() {
        return { id: "tick-1" }
      },
    })
    await db.database.client.insert(options).values({ key: "provider:email@1", value: "fake" })
    registerProviderOutbox(platform)
    const id = await enqueueProviderCall(db.database.client, {
      ref: "email@1",
      op: "send",
      input: mail,
      idempotencyKey: "tick-1:send",
    })
    const executed = await scheduler.tick(new Date(Date.now() + 60_000))
    expect(executed).toEqual(["provider-outbox"])
    const [row] = await db.all("SELECT status FROM jobs WHERE id = ?", [id])
    expect(row?.status).toBe("done")
  })

  it("marks a successful drain done with the result and idempotency key", async () => {
    db = await open()
    await migrate(db.database)
    const { platform } = testPlatform(db, { mail: true })
    const registry = providerRegistryFor(platform)
    const seen: unknown[] = []
    registry.register("email@1", "fake", {
      async send(input, options) {
        seen.push({ input, key: options?.idempotencyKey })
        return { id: "ok-1" }
      },
    })
    await db.database.client.insert(options).values({ key: "provider:email@1", value: "fake" })
    const id = await enqueueProviderCall(db.database.client, {
      ref: "email@1",
      op: "send",
      input: mail,
      idempotencyKey: "row-1:send",
    })
    const result = await drainOutbox(platform, { now: future(), workerId: "test" })
    expect(result).toEqual({ done: 1, retried: 0, failed: 0 })
    expect(seen).toEqual([{ input: mail, key: "row-1:send" }])
    const [row] = await db.all("SELECT status, args, last_error FROM jobs WHERE id = ?", [id])
    expect(row?.status).toBe("done")
    expect(row?.last_error).toBeNull()
    expect(JSON.parse(String(row?.args))).toEqual({ input: mail, result: { id: "ok-1" } })
  })

  it("requeues a failure with a later scheduled_at", async () => {
    db = await open()
    await migrate(db.database)
    const { platform } = testPlatform(db)
    providerRegistryFor(platform).register("email@1", "broken", {
      async send() {
        throw new Error("boom")
      },
    })
    await db.database.client.insert(options).values({ key: "provider:email@1", value: "broken" })
    const id = await enqueueProviderCall(db.database.client, {
      ref: "email@1",
      op: "send",
      input: mail,
      idempotencyKey: "row-2:send",
    })
    const now = future()
    const result = await drainOutbox(platform, { now, workerId: "test" })
    expect(result).toEqual({ done: 0, retried: 1, failed: 0 })
    const [row] = await db.all(
      "SELECT status, attempts, scheduled_at, last_error FROM jobs WHERE id = ?",
      [id],
    )
    expect(row?.status).toBe("queued")
    expect(row?.attempts).toBe(1)
    expect(String(row?.last_error)).toContain("failed")
    expect(Date.parse(String(row?.scheduled_at))).toBe(now.getTime() + 60_000)
  })

  it("fails with needsAttention after five failed attempts", async () => {
    db = await open()
    await migrate(db.database)
    const { platform } = testPlatform(db)
    providerRegistryFor(platform).register("email@1", "broken", {
      async send() {
        throw new Error("boom")
      },
    })
    await db.database.client.insert(options).values({ key: "provider:email@1", value: "broken" })
    const id = await enqueueProviderCall(db.database.client, {
      ref: "email@1",
      op: "send",
      input: mail,
      idempotencyKey: "row-3:send",
    })
    let clock = future()
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const result = await drainOutbox(platform, { now: clock, workerId: "test" })
      expect(result.retried + result.failed).toBe(1)
      const [row] = await db.all("SELECT scheduled_at FROM jobs WHERE id = ?", [id])
      clock = new Date(Date.parse(String(row?.scheduled_at)) + 1)
    }
    const [row] = await db.all("SELECT status, attempts, args FROM jobs WHERE id = ?", [id])
    expect(row?.status).toBe("failed")
    expect(row?.attempts).toBe(5)
    expect(JSON.parse(String(row?.args)).needsAttention).toBe(true)
  })

  it("reclaims an expired lock and skips a live lock", async () => {
    db = await open()
    await migrate(db.database)
    const { platform } = testPlatform(db)
    providerRegistryFor(platform).register("email@1", "fake", {
      async send() {
        return { id: "reclaimed-1" }
      },
    })
    await db.database.client.insert(options).values({ key: "provider:email@1", value: "fake" })
    const nowText = "2026-01-01T00:05:00.000Z"
    const base = {
      hook: "provider:email@1.send",
      args: JSON.stringify({ input: mail }),
      scheduled_at: nowText,
      attempts: 0,
      created_at: nowText,
      updated_at: nowText,
    }
    await insertRows(db, "jobs", [
      {
        ...base,
        id: "expired",
        status: "running",
        claimed_by: "dead",
        claimed_at: "2026-01-01T00:02:00.000Z",
        idempotency_key: "expired",
      },
      {
        ...base,
        id: "live",
        status: "running",
        claimed_by: "alive",
        claimed_at: "2026-01-01T00:04:00.000Z",
        idempotency_key: "live",
      },
    ])
    const result = await drainOutbox(platform, {
      now: new Date(nowText),
      workerId: "reclaimer",
    })
    expect(result).toEqual({ done: 1, retried: 0, failed: 0 })
    const rows = await db.all("SELECT id, status, claimed_by FROM jobs ORDER BY id")
    expect(rows).toEqual([
      { id: "expired", status: "done", claimed_by: null },
      { id: "live", status: "running", claimed_by: "alive" },
    ])
  })

  it("lists provider jobs with needsAttention for admins only", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    await openRegistration(db, "editor")
    const editor = await signUp(app, "editor@example.com", "203.0.113.2")
    const now = "2026-01-01T00:00:00.000Z"
    await insertRows(db, "jobs", [
      {
        id: "attention",
        hook: "provider:email@1.send",
        args: JSON.stringify({ input: mail, needsAttention: true }),
        status: "failed",
        scheduled_at: now,
        attempts: 5,
        idempotency_key: "attention",
        created_at: now,
        updated_at: now,
      },
      {
        id: "other",
        hook: "revisions_cleanup",
        status: "queued",
        scheduled_at: now,
        attempts: 0,
        created_at: now,
        updated_at: now,
      },
    ])
    const response = await call(app, "/wa-api/providers/outbox?status=failed", { cookie: admin })
    expect(response.status).toBe(200)
    const page = (
      await json<Envelope<{ items: { id: string; needsAttention: boolean }[] }>>(response)
    ).data
    expect(page.items).toEqual([expect.objectContaining({ id: "attention", needsAttention: true })])
    expect((await call(app, "/wa-api/providers/outbox", { cookie: editor })).status).toBe(403)
  })
})
