import { afterEach, describe, expect, it, vi } from "vitest"
import {
  createTestDatabase,
  openAuthApp,
  openRegistration,
  PASSWORD,
  SITE,
  sessionCookie,
  signUp,
  type TestApp,
  type TestDb,
  tempSqlite,
} from "../../../../integration-tests/helpers"

vi.setConfig({ testTimeout: 30_000 })

function testDb(): TestDb {
  const raw = tempSqlite()
  return { ...raw, database: createTestDatabase(raw) }
}

interface FormOptions {
  origin?: string
  cookie?: string
  ip?: string
}

function postForm(
  app: TestApp,
  path: string,
  fields: Record<string, string>,
  options: FormOptions = {},
) {
  const headers: Record<string, string> = {
    origin: options.origin ?? SITE,
    "content-type": "application/x-www-form-urlencoded",
    "x-forwarded-for": options.ip ?? "203.0.113.1",
  }
  if (options.cookie) headers.cookie = options.cookie
  return app.request(`${SITE}${path}`, {
    method: "POST",
    headers,
    body: new URLSearchParams(fields).toString(),
  })
}

describe("site-auth form routes", () => {
  let db: TestDb
  afterEach(() => db?.close())

  it("redirects with #wa-auth-closed while registration is closed", async () => {
    db = testDb()
    const { app } = await openAuthApp(db)
    await signUp(app, "admin@example.com")
    const response = await postForm(app, "/wa-api/site-auth/register", {
      name: "Guest",
      email: "guest@example.com",
      password: PASSWORD,
      _return: "/welcome",
    })
    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe("/welcome#wa-auth-closed")
    expect(sessionCookie(response)).toBeNull()
    expect(await db.all("SELECT email FROM user WHERE email = ?", ["guest@example.com"])).toEqual(
      [],
    )
  })

  it("registers when open and forwards the session cookie", async () => {
    db = testDb()
    const { app } = await openAuthApp(db)
    await signUp(app, "admin@example.com")
    await openRegistration(db, "subscriber")
    const response = await postForm(app, "/wa-api/site-auth/register", {
      name: "Guest",
      email: "guest@example.com",
      password: PASSWORD,
      _return: "/welcome",
    })
    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe("/welcome#wa-auth-registered")
    const cookie = sessionCookie(response)
    expect(cookie).not.toBeNull()
    const me = await app.request(`${SITE}/wa-api/me`, { headers: { cookie: cookie ?? "" } })
    expect(me.status).toBe(200)
  })

  it("answers #wa-auth-invalid on a wrong password and signs in with the right one", async () => {
    db = testDb()
    const { app } = await openAuthApp(db)
    await signUp(app, "admin@example.com")
    const wrong = await postForm(app, "/wa-api/site-auth/login", {
      email: "admin@example.com",
      password: "not-the-password",
      _return: "/login",
    })
    expect(wrong.status).toBe(303)
    expect(wrong.headers.get("location")).toBe("/login#wa-auth-invalid")
    expect(sessionCookie(wrong)).toBeNull()

    const right = await postForm(app, "/wa-api/site-auth/login", {
      email: "admin@example.com",
      password: PASSWORD,
      _return: "/dashboard",
    })
    expect(right.headers.get("location")).toBe("/dashboard#wa-auth-signed-in")
    const cookie = sessionCookie(right)
    expect(cookie).not.toBeNull()

    const out = await postForm(
      app,
      "/wa-api/site-auth/logout",
      { _return: "/" },
      { cookie: cookie ?? "" },
    )
    expect(out.status).toBe(303)
    expect(out.headers.get("location")).toBe("/#wa-auth-signed-out")
    expect(out.headers.getSetCookie().some((value) => value.startsWith("wa.session=;"))).toBe(true)
  })

  it("rejects a foreign Origin", async () => {
    db = testDb()
    const { app } = await openAuthApp(db)
    const response = await postForm(
      app,
      "/wa-api/site-auth/register",
      { name: "Guest", email: "guest@example.com", password: PASSWORD },
      { origin: "http://evil.test" },
    )
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({
      success: false,
      error: { code: "CSRF_REJECTED" },
    })
  })

  it("falls back to / for a foreign _return", async () => {
    db = testDb()
    const { app } = await openAuthApp(db)
    await openRegistration(db, "subscriber")
    const foreign = await postForm(app, "/wa-api/site-auth/register", {
      name: "Guest",
      email: "guest@example.com",
      password: PASSWORD,
      _return: "https://evil.test/x",
    })
    expect(foreign.status).toBe(303)
    expect(foreign.headers.get("location")).toBe("/#wa-auth-registered")
    const protocolRelative = await postForm(app, "/wa-api/site-auth/register", {
      name: "Guest 2",
      email: "guest2@example.com",
      password: PASSWORD,
      _return: "//evil.test/x",
    })
    expect(protocolRelative.headers.get("location")).toBe("/#wa-auth-registered")
  })
})
