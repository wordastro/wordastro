import { randomBytes } from "node:crypto"
import {
  createApp,
  enqueueJob,
  HookEngine,
  providerRegistryFor,
  ROLE_CAPABILITIES,
  type ServiceContext,
} from "@wa/core"
import { ensureCoreContent, migrate } from "@wa/db"
import type { Platform } from "@wa/platform"
import { afterEach, expect, it, vi } from "vitest"
import { createNodeSecrets } from "../../../packages/platform/src/node/secrets.ts"
import {
  call,
  describeEachTarget,
  insertRows,
  json,
  openRegistration,
  SITE,
  signUp,
  type TestDb,
  testPlatform,
} from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string }
}
interface Check {
  id: string
  status: string
  category: string
  label: string
  description: string
}
interface JobBody {
  id: string
  hook: string
  status: string
  attempts: number
  lastError: string | null
}

vi.setConfig({ testTimeout: 30_000 })

const KEY = `key-${randomBytes(12).toString("hex")}`

async function data<T>(response: Promise<Response> | Response): Promise<T> {
  return (await json<Envelope<T>>(await response)).data
}

async function open(db: TestDb, encryptionKey?: string) {
  await migrate(db.database)
  await ensureCoreContent(db.database)
  const { platform } = testPlatform(db)
  const env = { WA_AUTH_SECRET: randomBytes(32).toString("hex"), WA_ENCRYPTION_KEY: encryptionKey }
  platform.secrets = createNodeSecrets({ env })
  const app = createApp(platform, "node", { siteUrl: SITE })
  const admin = await signUp(app, "admin@example.com")
  await openRegistration(db, "editor")
  const editor = await signUp(app, "editor@example.com", "203.0.113.2")
  return { app, admin, editor, platform }
}

function adminCtx(platform: Platform): ServiceContext {
  const capabilities = new Set(ROLE_CAPABILITIES.administrator)
  return {
    platform,
    hooks: new HookEngine(),
    providers: providerRegistryFor(platform).bind(platform).providers,
    user: { id: "admin", role: "administrator", capabilities },
  }
}

const now = "2026-12-01T00:00:00.000Z"

await describeEachTarget("tools API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("reports site health without secret values", async () => {
    db = await openDb()
    const { app, admin, editor } = await open(db, KEY)
    await insertRows(db, "jobs", [
      {
        id: "j1",
        hook: "x",
        status: "failed",
        scheduled_at: now,
        attempts: 1,
        created_at: now,
        updated_at: now,
      },
    ])
    await insertRows(db, "options", [{ key: "site:blog_public", value: "0", autoload: 1 }])
    const response = await call(app, "/wa-api/site-health", { cookie: admin })
    expect(response.status).toBe(200)
    const text = await response.text()
    expect(text).not.toContain(KEY)
    const health = (
      JSON.parse(text) as Envelope<{ checks: Check[]; info: Record<string, unknown> }>
    ).data
    const status = Object.fromEntries(health.checks.map((item) => [item.id, item.status]))
    expect(status).toEqual({
      https: "recommended",
      encryption_key: "good",
      migrations: "good",
      fts5: "good",
      search_engines: "recommended",
      failed_jobs: "recommended",
      storage: "critical",
    })
    expect(health.info.profile).toBe("node")
    expect(typeof health.info.appVersion).toBe("string")
    expect((await call(app, "/wa-api/site-health", { cookie: editor })).status).toBe(403)
  })

  it("flags a missing encryption key as critical", async () => {
    db = await openDb()
    const { app, admin } = await open(db)
    const health = await data<{ checks: Check[] }>(
      call(app, "/wa-api/site-health", { cookie: admin }),
    )
    expect(health.checks.find((item) => item.id === "encryption_key")?.status).toBe("critical")
  })

  it("lists, runs, retries and deletes jobs", async () => {
    db = await openDb()
    const { app, admin, editor, platform } = await open(db)
    await insertRows(db, "jobs", [
      {
        id: "jf",
        hook: "unknown_hook",
        status: "failed",
        scheduled_at: now,
        attempts: 1,
        last_error: "boom",
        created_at: now,
        updated_at: now,
      },
      {
        id: "jd",
        hook: "x",
        status: "done",
        scheduled_at: now,
        attempts: 1,
        created_at: now,
        updated_at: now,
      },
    ])
    // Two revisions for one entry; keep one, so the cleanup job deletes the older.
    await insertRows(db, "entries", [
      {
        id: "e1",
        collection: "posts",
        slug: "a",
        status: "draft",
        translation_group: "e1",
        created_at: now,
        updated_at: now,
      },
    ])
    await insertRows(db, "revisions", [
      { id: "r1", entry_id: "e1", kind: "manual", created_at: "2026-01-01", updated_at: now },
      { id: "r2", entry_id: "e1", kind: "manual", created_at: "2026-02-01", updated_at: now },
    ])
    await insertRows(db, "options", [{ key: "site:revisions_keep", value: "1", autoload: 1 }])
    const queued = await enqueueJob(adminCtx(platform), "revisions_cleanup")

    const page = await data<{ items: JobBody[]; counts: Record<string, number> }>(
      call(app, "/wa-api/jobs", { cookie: admin }),
    )
    expect(page.counts).toEqual({ all: 3, queued: 1, running: 0, done: 1, failed: 1 })
    const failedTab = await data<{ items: JobBody[] }>(
      call(app, "/wa-api/jobs?status=failed", { cookie: admin }),
    )
    expect(failedTab.items.map((item) => item.id)).toEqual(["jf"])

    const ran = await data<JobBody>(
      call(app, `/wa-api/jobs/${queued.id}/run`, { cookie: admin, method: "POST" }),
    )
    expect(ran).toMatchObject({ status: "done", attempts: 1, lastError: null })
    expect((await db.all("SELECT id FROM revisions")).map((row) => row.id)).toEqual(["r2"])

    // An unknown hook fails through the same runner.
    const retried = await data<JobBody>(
      call(app, "/wa-api/jobs/jf/retry", { cookie: admin, method: "POST" }),
    )
    expect(retried.status).toBe("queued")
    const again = await data<JobBody>(
      call(app, "/wa-api/jobs/jf/run", { cookie: admin, method: "POST" }),
    )
    expect(again).toMatchObject({
      status: "failed",
      attempts: 2,
      lastError: "No handler for hook: unknown_hook",
    })
    expect(
      (await call(app, "/wa-api/jobs/jd/retry", { cookie: admin, method: "POST" })).status,
    ).toBe(409)

    expect((await call(app, "/wa-api/jobs/jd", { cookie: editor, method: "DELETE" })).status).toBe(
      403,
    )
    expect((await call(app, "/wa-api/jobs", { cookie: editor })).status).toBe(403)
    expect((await call(app, "/wa-api/jobs/jd", { cookie: admin, method: "DELETE" })).status).toBe(
      200,
    )
    expect((await call(app, "/wa-api/jobs/jd", { cookie: admin, method: "DELETE" })).status).toBe(
      404,
    )
  })
})
