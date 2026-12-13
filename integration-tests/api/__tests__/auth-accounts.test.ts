import { afterEach, expect, it, vi } from "vitest"
import {
  call,
  describeEachTarget,
  disableUser,
  json,
  openAuthApp,
  openRegistration,
  PASSWORD,
  sessionCookie,
  signUp,
  type TestDb,
} from "../../helpers"

// scrypt password hashing on Miniflare D1 is slow when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30_000 })

interface Envelope {
  data?: { role: string }
  error?: { code: string }
}

const emails = ["first@example.com", "second@example.com", "third@example.com"]

await describeEachTarget("auth accounts", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  // End-to-end outcome; the interleaving itself is forced in core/__tests__/first-admin.test.ts.
  it("makes exactly one administrator out of concurrent first sign-ups", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const responses = await Promise.all(
      emails.map((email, index) =>
        call(app, "/wa-api/auth/sign-up/email", {
          body: { email, password: PASSWORD, name: `User ${index}` },
          ip: `192.0.2.${index + 1}`,
        }),
      ),
    )
    const admins = await db.all("SELECT email FROM user WHERE role = 'administrator'")
    expect(admins).toHaveLength(1)
    // Registration is closed, so every other sign-up is rejected and leaves no user behind.
    expect(responses.filter((response) => response.status === 200)).toHaveLength(1)
    expect(await db.all("SELECT id FROM user")).toHaveLength(1)
  })

  it("gives the losers the default role when registration is open", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    await openRegistration(db, "author")
    const responses = await Promise.all(
      emails.map((email, index) =>
        call(app, "/wa-api/auth/sign-up/email", {
          body: { email, password: PASSWORD, name: `User ${index}` },
          ip: `192.0.2.${index + 1}`,
        }),
      ),
    )
    expect(responses.map((response) => response.status)).toEqual([200, 200, 200])
    const roles = (await db.all("SELECT role FROM user ORDER BY role")).map((row) => row.role)
    expect(roles).toEqual(["administrator", "author", "author"])
  })

  it("refuses to sign in a disabled account", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const cookie = await signUp(app, "admin@example.com")
    await disableUser(db, "admin@example.com")

    const signIn = await call(app, "/wa-api/auth/sign-in/email", {
      body: { email: "admin@example.com", password: PASSWORD },
    })
    expect(signIn.status).toBe(403)
    expect(sessionCookie(signIn)).toBeNull()
    expect(await db.all("SELECT id FROM session WHERE token IS NOT NULL")).toHaveLength(1)

    const me = await call(app, "/wa-api/me", { cookie })
    expect((await json<Envelope>(me)).error?.code).toBe("UNAUTHENTICATED")
  })
})
