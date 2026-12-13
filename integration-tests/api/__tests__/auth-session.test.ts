import { afterEach, expect, it, vi } from "vitest"
import {
  call,
  describeEachTarget,
  json,
  openAuthApp,
  openRegistration,
  PASSWORD,
  sessionCookie,
  signUp,
  type TestDb,
} from "../../helpers"

interface MeBody {
  success: boolean
  data: { user: { email: string }; role: string; capabilities: string[]; via: string }
  error?: { code: string }
}

// scrypt password hashing on Miniflare D1 is slow when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("auth sessions", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("signs up the first user as administrator and the session cookie reaches /wa-api/me", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const response = await call(app, "/wa-api/auth/sign-up/email", {
      body: { email: "admin@example.com", password: PASSWORD, name: "Admin" },
    })
    expect(response.status).toBe(200)
    const raw = response.headers.getSetCookie().find((value) => value.startsWith("wa.session="))
    expect(raw).toMatch(/HttpOnly/i)
    expect(raw).toMatch(/SameSite=Lax/i)
    const signUpBody = await response.clone().json()
    expect(signUpBody).not.toHaveProperty("token")
    expect(signUpBody.user.email).toBe("admin@example.com")

    const me = await call(app, "/wa-api/me", { cookie: sessionCookie(response) ?? "" })
    const body = await json<MeBody>(me)
    expect(me.status).toBe(200)
    expect(body.data.user.email).toBe("admin@example.com")
    expect(body.data.role).toBe("administrator")
    expect(body.data.capabilities).toContain("settings:manage")
    expect(body.data.via).toBe("session")
  })

  it("answers 401 with the error envelope without a session", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const response = await call(app, "/wa-api/me")
    expect(response.status).toBe(401)
    expect((await json<MeBody>(response)).error?.code).toBe("UNAUTHENTICATED")
  })

  it("signs in with the right password and rejects a wrong one", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    await signUp(app, "admin@example.com")
    const wrong = await call(app, "/wa-api/auth/sign-in/email", {
      body: { email: "admin@example.com", password: "not-the-password" },
    })
    expect(wrong.status).toBe(401)
    expect(sessionCookie(wrong)).toBeNull()

    const right = await call(app, "/wa-api/auth/sign-in/email", {
      body: { email: "admin@example.com", password: PASSWORD },
    })
    expect(right.status).toBe(200)
    expect(await right.clone().json()).not.toHaveProperty("token")
    const me = await call(app, "/wa-api/me", { cookie: sessionCookie(right) ?? "" })
    expect(me.status).toBe(200)
  })

  it("rate limits sign-in attempts per client IP", async () => {
    db = await open()
    // The limiter uses fixed windows; a pinned clock keeps all attempts inside one window.
    let clock = 1_000 * 60_000
    const { app } = await openAuthApp(db, { now: () => clock })
    await signUp(app, "admin@example.com")
    const attempt = (ip: string) =>
      call(app, "/wa-api/auth/sign-in/email", {
        body: { email: "admin@example.com", password: "not-the-password" },
        ip,
      })
    for (let index = 0; index < 10; index += 1) {
      expect((await attempt("198.51.100.7")).status).toBe(401)
    }
    const blocked = await attempt("198.51.100.7")
    expect(blocked.status).toBe(429)
    expect((await json<MeBody>(blocked)).error?.code).toBe("RATE_LIMITED")
    expect(blocked.headers.get("retry-after")).not.toBeNull()
    expect((await attempt("198.51.100.8")).status).toBe(401)
    clock += 60_000
    expect((await attempt("198.51.100.7")).status).toBe(401)
  })

  it("keeps registration closed after the first user unless the site opens it", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    await signUp(app, "admin@example.com")
    const response = await call(app, "/wa-api/auth/sign-up/email", {
      body: { email: "guest@example.com", password: PASSWORD, name: "Guest" },
    })
    expect(response.status).toBe(403)
    expect(sessionCookie(response)).toBeNull()
  })

  it("ignores a role sent in the sign-up body", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    await signUp(app, "admin@example.com")
    await openRegistration(db, "subscriber")
    const response = await call(app, "/wa-api/auth/sign-up/email", {
      body: { email: "sneaky@example.com", password: PASSWORD, name: "S", role: "administrator" },
    })
    expect(response.status).toBe(200)
    const me = await json<MeBody>(
      await call(app, "/wa-api/me", { cookie: sessionCookie(response) ?? "" }),
    )
    expect(me.data.role).toBe("subscriber")
  })
})
