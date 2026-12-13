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
  type TestApp,
  type TestDb,
} from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string; fields?: Record<string, string> }
}

vi.setConfig({ testTimeout: 30_000 })

async function open(db: TestDb) {
  const { app } = await openAuthApp(db)
  await signUp(app, "admin@example.com")
  await openRegistration(db, "subscriber")
  const reader = await signUp(app, "reader@example.com", "203.0.113.2")
  return { app, reader }
}

async function signIn(app: TestApp, password = PASSWORD, ip = "198.51.100.7") {
  const response = await call(app, "/wa-api/auth/sign-in/email", {
    body: { email: "reader@example.com", password },
    ip,
  })
  return response.status === 200 ? sessionCookie(response) : null
}

await describeEachTarget("profile API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("updates the caller's own profile fields", async () => {
    db = await openDb()
    const { app, reader } = await open(db)
    const body = {
      firstName: "Rea",
      lastName: "Der",
      nickname: "rd",
      displayName: "Rea Der",
      url: "https://example.com",
      bio: "Hello",
      adminColor: "ocean",
      adminBarFront: false,
    }
    const saved = await call(app, "/wa-api/me/profile", { cookie: reader, method: "PATCH", body })
    expect(saved.status).toBe(200)
    expect((await json<Envelope>(saved)).data).toMatchObject(body)
    const read = await json<Envelope>(await call(app, "/wa-api/me/profile", { cookie: reader }))
    expect(read.data).toMatchObject({ displayName: "Rea Der", adminBarFront: false })
    const taken = await call(app, "/wa-api/me/profile", {
      cookie: reader,
      method: "PATCH",
      body: { email: "admin@example.com" },
    })
    expect(taken.status).toBe(409)
    const badUrl = await call(app, "/wa-api/me/profile", {
      cookie: reader,
      method: "PATCH",
      body: { url: "javascript:alert(1)" },
    })
    expect(badUrl.status).toBe(422)
  })

  it("changes the password only with the current one", async () => {
    db = await openDb()
    const { app, reader } = await open(db)
    const next = "another-long-passphrase"
    const wrong = await call(app, "/wa-api/me/password", {
      cookie: reader,
      body: { currentPassword: "not-my-password", newPassword: next },
    })
    expect((await json<Envelope>(wrong)).error?.code).toBe("INVALID_PASSWORD")
    const weak = await call(app, "/wa-api/me/password", {
      cookie: reader,
      body: { currentPassword: PASSWORD, newPassword: "short" },
    })
    expect(weak.status).toBe(422)
    const changed = await call(app, "/wa-api/me/password", {
      cookie: reader,
      body: { currentPassword: PASSWORD, newPassword: next },
    })
    expect(changed.status).toBe(200)
    expect(await signIn(app, PASSWORD)).toBeNull()
    expect(await signIn(app, next)).toBeTruthy()
  })

  it("logs out everywhere else but keeps the current session", async () => {
    db = await openDb()
    const { app, reader } = await open(db)
    const other = (await signIn(app)) ?? ""
    expect((await call(app, "/wa-api/me", { cookie: other })).status).toBe(200)
    const revoked = await call(app, "/wa-api/me/sessions/revoke-others", {
      cookie: reader,
      method: "POST",
    })
    expect(revoked.status).toBe(200)
    expect((await call(app, "/wa-api/me", { cookie: other })).status).toBe(401)
    expect((await call(app, "/wa-api/me", { cookie: reader })).status).toBe(200)
  })

  it("creates, lists and revokes application passwords", async () => {
    db = await openDb()
    const { app, reader } = await open(db)
    const created = await call(app, "/wa-api/api-tokens", {
      cookie: reader,
      body: { name: "Laptop", scopes: ["content", "media"] },
    })
    expect(created.status).toBe(201)
    const token = (await json<Envelope<{ id: string; token: string }>>(created)).data
    expect(token.token).toMatch(/^wa_/)
    const list = await json<Envelope<Record<string, unknown>[]>>(
      await call(app, "/wa-api/api-tokens", { cookie: reader }),
    )
    expect(list.data).toHaveLength(1)
    expect(list.data[0]).toMatchObject({ id: token.id, name: "Laptop" })
    expect(JSON.stringify(list.data)).not.toContain(token.token)
    const bearer = { authorization: `Bearer ${token.token}` }
    expect((await call(app, "/wa-api/me/password", { headers: bearer, body: {} })).status).toBe(403)
    const gone = await call(app, `/wa-api/api-tokens/${token.id}`, {
      cookie: reader,
      method: "DELETE",
    })
    expect(gone.status).toBe(200)
    expect((await call(app, "/wa-api/me", { headers: bearer })).status).toBe(401)
  })
})
