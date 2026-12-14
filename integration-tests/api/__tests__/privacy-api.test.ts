import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { confirmPrivacyRequest, createApp, HookEngine, type PrivacyGroup } from "@wa/core"
import { ensureCoreContent, migrate } from "@wa/db"
import { afterEach, expect, it, vi } from "vitest"
import { createLocalStorage } from "../../../packages/platform/src/node/storage-local.ts"
import {
  call,
  describeEachTarget,
  insertRows,
  json,
  openRegistration,
  SITE,
  signUp,
  type TestApp,
  type TestDb,
  testPlatform,
} from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string }
}
interface RequestBody {
  id: string
  status: string
  email: string
}
interface Created {
  request: RequestBody
  emailSent: boolean
}
interface RunBody {
  request: RequestBody
  downloadUrl?: string
  erase?: { removed: number; retained: number }
}

vi.setConfig({ testTimeout: 30_000 })

const EMAIL = "writer@example.com"
const now = "2026-12-01T00:00:00.000Z"
let failing = false

async function data<T>(response: Promise<Response> | Response): Promise<T> {
  return (await json<Envelope<T>>(await response)).data
}

async function open(db: TestDb) {
  await migrate(db.database)
  await ensureCoreContent(db.database)
  const dir = mkdtempSync(join(tmpdir(), "wa-privacy-"))
  const storage = createLocalStorage({ kind: "local", dir })
  const { platform, sent } = testPlatform(db, { storage, mail: true })
  const log = { warn: vi.fn(), error: vi.fn() }
  const hooks = new HookEngine(log)
  // A plugin exporter registered through the same hook as the built-ins.
  hooks.register({
    id: "newsletter",
    capabilities: [],
    hooks: {
      "privacy:exporters": (event) => {
        // The message carries personal data on purpose: it must never reach the log.
        if (failing) throw new Error(`newsletter lookup failed for ${event.email}`)
        event.groups.push({ id: "newsletter", label: "Newsletter", items: [{ subscribed: true }] })
      },
    },
  })
  const app = createApp(platform, "node", { siteUrl: SITE, hooks })
  const admin = await signUp(app, "admin@example.com")
  await openRegistration(db, "author")
  const writer = await signUp(app, EMAIL, "203.0.113.2")
  const created = await call(app, "/wa-api/entries", {
    cookie: writer,
    body: { collection: "posts", title: "Writer post" },
  })
  const entryId = (await data<{ id: string }>(created)).id
  await insertRows(db, "comments", [
    {
      id: "c1",
      entry_id: entryId,
      author_name: "Writer",
      author_email: EMAIL,
      author_url: "https://writer.example",
      author_ip_hash: "hash",
      user_agent: "Agent",
      content: "Kept words",
      status: "approved",
      created_at: now,
      updated_at: now,
    },
  ])
  return { app, admin, writer, platform, sent, log, entryId }
}

const tokenOf = (text: string | undefined) =>
  decodeURIComponent(/token=([^\s&]+)/.exec(text ?? "")?.[1] ?? "")

const confirmPath = (token: string) => `/wa-api/privacy/confirm?token=${encodeURIComponent(token)}`
const confirm = (app: TestApp, token: string, ip?: string) =>
  call(app, confirmPath(token), { method: "POST", ip })

await describeEachTarget("privacy API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("exports and erases personal data after the email confirmation", async () => {
    db = await openDb()
    const consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((name) =>
      vi.spyOn(console, name).mockImplementation(() => {}),
    )
    const { app, admin, writer, platform, sent, log, entryId } = await open(db)

    // Permissions: an author has no `tools:privacy`.
    expect(
      (await call(app, "/wa-api/privacy-requests?kind=export", { cookie: writer })).status,
    ).toBe(403)
    const body = { kind: "export", username_or_email: "writer", send_confirmation_email: true }
    expect((await call(app, "/wa-api/privacy-requests", { cookie: writer, body })).status).toBe(403)

    const response = await call(app, "/wa-api/privacy-requests", { cookie: admin, body })
    expect(response.status).toBe(201)
    const created = await data<Created>(response)
    expect(created).toMatchObject({ emailSent: true, request: { status: "pending", email: EMAIL } })
    expect((await call(app, "/wa-api/privacy-requests", { cookie: admin, body })).status).toBe(409)
    const id = created.request.id
    const run = () =>
      call(app, `/wa-api/privacy-requests/${id}/run`, { method: "POST", cookie: admin })
    expect((await run()).status).toBe(409)

    const token = tokenOf(sent[0]?.text)
    expect(sent[0]?.to).toBe(EMAIL)
    expect((await confirm(app, "bad")).status).toBe(400)
    expect((await confirm(app, `${id}.${"0".repeat(64)}`)).status).toBe(400)
    await expect(
      confirmPrivacyRequest(platform, token, Date.now() + 25 * 3600_000),
    ).rejects.toThrow()
    // Opening the link (or a mail scanner prefetching it) only shows the confirm step.
    const step = await call(app, confirmPath(token))
    expect(step.status).toBe(200)
    expect(await step.text()).toContain('<form method="post">')
    expect((await run()).status).toBe(409)
    expect((await confirm(app, token)).status).toBe(200)
    expect((await confirm(app, token)).status).toBe(400)

    const result = await data<RunBody>(run())
    expect(result.request.status).toBe("completed")
    const link = new URL(result.downloadUrl ?? "")
    const file = await app.request(`${SITE}${link.pathname}${link.search}`)
    expect(file.status).toBe(200)
    const html = await file.text()
    const embedded =
      /<script type="application\/json" id="wa-personal-data">([\s\S]*?)<\/script>/.exec(html)
    const { groups } = JSON.parse(embedded?.[1] ?? "{}") as { groups: PrivacyGroup[] }
    expect(groups.map((group) => group.id)).toEqual([
      "profile",
      "comments",
      "entries",
      "newsletter",
    ])
    expect(groups[0]?.items[0]).toMatchObject({ email: EMAIL })
    expect(groups[1]?.items[0]).toMatchObject({ content: "Kept words", authorEmail: EMAIL })
    expect(groups[2]?.items[0]).toMatchObject({ id: entryId })
    const direct = await call(app, `/wa-api/privacy-requests/${id}/download`, { cookie: admin })
    expect(direct.status).toBe(200)
    expect(
      (await call(app, `/wa-api/privacy-requests/${id}/download`, { cookie: writer })).status,
    ).toBe(403)

    // Erase without the email: the request starts confirmed.
    const erase = await data<Created>(
      call(app, "/wa-api/privacy-requests", {
        cookie: admin,
        body: { kind: "erase", username_or_email: EMAIL, send_confirmation_email: false },
      }),
    )
    expect(erase.request.status).toBe("confirmed")
    const erased = await data<RunBody>(
      call(app, `/wa-api/privacy-requests/${erase.request.id}/run`, {
        method: "POST",
        cookie: admin,
      }),
    )
    expect(erased.erase).toMatchObject({ removed: 1, retained: 1 })
    const [comment] = await db.all("SELECT * FROM comments WHERE id = 'c1'")
    expect(comment).toMatchObject({
      author_name: "Anonymous",
      author_email: null,
      author_url: null,
      author_ip_hash: null,
      user_agent: null,
      content: "Kept words",
    })
    expect(await db.all("SELECT id FROM entries WHERE id = ?", [entryId])).toHaveLength(1)

    const page = await data<{ counts: Record<string, number> }>(
      call(app, "/wa-api/privacy-requests?kind=export", { cookie: admin }),
    )
    expect(page.counts).toMatchObject({ all: 1, completed: 1 })
    const removed = await call(app, `/wa-api/privacy-requests/${id}`, {
      method: "DELETE",
      cookie: admin,
    })
    expect(removed.status).toBe(200)
    expect((await app.request(`${SITE}${link.pathname}${link.search}`)).status).toBe(404)

    // No personal data in any log line.
    const lines = [...consoleSpies, log.warn, log.error].flatMap((spy) => spy.mock.calls.flat())
    expect(lines.map(String).filter((line) => line.includes("writer"))).toEqual([])
    for (const spy of consoleSpies) spy.mockRestore()
  })

  it("marks the request failed when a plugin exporter throws, without logging its message", async () => {
    db = await openDb()
    const { app, admin, log } = await open(db)
    const body = { kind: "export", username_or_email: EMAIL, send_confirmation_email: false }
    const { request } = await data<Created>(
      call(app, "/wa-api/privacy-requests", { cookie: admin, body }),
    )
    failing = true
    const response = await call(app, `/wa-api/privacy-requests/${request.id}/run`, {
      method: "POST",
      cookie: admin,
    })
    failing = false
    expect(response.status).toBe(500)
    const list = await data<{ items: RequestBody[] }>(
      call(app, "/wa-api/privacy-requests?kind=export", { cookie: admin }),
    )
    expect(list.items.find((item) => item.id === request.id)?.status).toBe("failed")
    const lines = log.error.mock.calls.flat().map(String)
    expect(lines.some((line) => line.includes('"newsletter"') && line.includes("Error"))).toBe(true)
    expect(lines.filter((line) => line.includes(EMAIL))).toEqual([])
  })

  it("rate limits the public confirmation per client IP", async () => {
    db = await openDb()
    const { app } = await open(db)
    const forged = `${"0".repeat(26)}.${"0".repeat(64)}`
    for (let attempt = 0; attempt < 10; attempt += 1) {
      expect((await confirm(app, forged, "198.51.100.7")).status).toBe(400)
    }
    expect((await confirm(app, forged, "198.51.100.7")).status).toBe(429)
    expect((await confirm(app, forged, "198.51.100.8")).status).toBe(400)
  })

  it("finds the requester by username and rejects an unknown one", async () => {
    db = await openDb()
    const { app, admin } = await open(db)
    const user = {
      username: "jane.doe",
      email: "jane@example.com",
      password: "Long-pass-2026!x",
      role: "subscriber",
    }
    expect((await call(app, "/wa-api/users", { cookie: admin, body: user })).status).toBe(201)
    const add = (username_or_email: string) =>
      call(app, "/wa-api/privacy-requests", {
        cookie: admin,
        body: { kind: "export", username_or_email, send_confirmation_email: false },
      })
    const found = await data<Created>(add("jane.doe"))
    expect(found.request.email).toBe("jane@example.com")
    expect((await add("nobody")).status).toBe(422)
  })
})
