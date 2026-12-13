import { ok, requireCapability } from "@wa/core"
import { afterEach, expect, it, vi } from "vitest"
import {
  call,
  describeEachTarget,
  json,
  openAuthApp,
  openRegistration,
  signUp,
  type TestApp,
  type TestDb,
} from "../../helpers"

interface Envelope {
  success: boolean
  data?: { capabilities: string[]; role: string }
  error?: { code: string }
}

/** A probe route guarded by one capability, mounted the way real routes are. */
function withProbe(app: TestApp): TestApp {
  app.get("/probe/settings", requireCapability("settings:manage"), (c) => ok(c, { ok: true }))
  app.post("/probe/content", requireCapability("content:create"), (c) => ok(c, { ok: true }))
  return app
}

// scrypt password hashing on Miniflare D1 is slow when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("auth capabilities", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("gives 403 to a role without the capability and 200 to one with it", async () => {
    db = await open()
    const app = withProbe((await openAuthApp(db)).app)
    const admin = await signUp(app, "admin@example.com")
    await openRegistration(db, "contributor")
    const contributor = await signUp(app, "writer@example.com")

    const denied = await call(app, "/wa-api/probe/settings", { cookie: contributor })
    expect(denied.status).toBe(403)
    expect((await json<Envelope>(denied)).error?.code).toBe("FORBIDDEN")
    expect((await call(app, "/wa-api/probe/settings", { cookie: admin })).status).toBe(200)
    expect((await call(app, "/wa-api/probe/settings")).status).toBe(401)

    const me = await json<Envelope>(await call(app, "/wa-api/me", { cookie: contributor }))
    expect(me.data?.role).toBe("contributor")
    expect(me.data?.capabilities).toContain("content:create")
    expect(me.data?.capabilities).not.toContain("content:publish_own")
  })

  it("rejects a cookie-authenticated write without X-WA-Request or from another origin", async () => {
    db = await open()
    const app = withProbe((await openAuthApp(db)).app)
    const admin = await signUp(app, "admin@example.com")

    const noHeader = await call(app, "/wa-api/probe/content", {
      body: {},
      cookie: admin,
      csrf: false,
    })
    expect(noHeader.status).toBe(403)
    expect((await json<Envelope>(noHeader)).error?.code).toBe("CSRF_REJECTED")

    const crossSite = await call(app, "/wa-api/probe/content", {
      body: {},
      cookie: admin,
      headers: { origin: "https://evil.example" },
    })
    expect(crossSite.status).toBe(403)

    const sameSite = await call(app, "/wa-api/probe/content", {
      body: {},
      cookie: admin,
      headers: { origin: "http://localhost" },
    })
    expect(sameSite.status).toBe(200)
  })

  it("rejects a cross-site POST to the auth endpoints", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const response = await call(app, "/wa-api/auth/sign-out", {
      body: {},
      cookie: admin,
      headers: { origin: "https://evil.example" },
    })
    expect(response.status).toBe(403)
    expect((await call(app, "/wa-api/me", { cookie: admin })).status).toBe(200)
  })

  it("answers the magic link request with a feature error when mail is disabled", async () => {
    db = await open()
    const { app } = await openAuthApp(db, { mail: false })
    const response = await call(app, "/wa-api/auth/sign-in/magic-link", {
      body: { email: "admin@example.com" },
    })
    expect(response.status).toBe(503)
    expect((await json<Envelope>(response)).error?.code).toBe("FEATURE_DISABLED")
  })

  it("sends the magic link through the platform mailer when mail is enabled", async () => {
    db = await open()
    const { app, sent } = await openAuthApp(db, { mail: true })
    await signUp(app, "admin@example.com")
    const response = await call(app, "/wa-api/auth/sign-in/magic-link", {
      body: { email: "admin@example.com" },
    })
    expect(response.status).toBe(200)
    expect(sent).toHaveLength(1)
    expect(sent[0]?.text).toContain("/wa-api/auth/magic-link/verify?token=")
  })
})
