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

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string }
}

interface CreatedToken {
  id: string
  token: string
  scopes: string[]
}

function withProbe(app: TestApp): TestApp {
  app.get("/probe/settings", requireCapability("settings:manage"), (c) => ok(c, { ok: true }))
  app.get("/probe/content", requireCapability("content:edit_others"), (c) => ok(c, { ok: true }))
  return app
}

async function createToken(app: TestApp, cookie: string, scopes: string[]): Promise<CreatedToken> {
  const response = await call(app, "/wa-api/api-tokens", {
    body: { name: "CLI", scopes },
    cookie,
  })
  expect(response.status).toBe(201)
  return (await json<Envelope<CreatedToken>>(response)).data
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` })

// scrypt password hashing on Miniflare D1 is slow when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("api tokens", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("authenticates with Bearer and Basic, records last use and stops working once revoked", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const created = await createToken(app, admin, ["full"])
    expect(created.token).toMatch(/^wa_/)

    const me = await call(app, "/wa-api/me", { headers: bearer(created.token) })
    expect(me.status).toBe(200)
    expect((await json<Envelope<{ via: string }>>(me)).data.via).toBe("token")

    const basic = btoa(`admin@example.com:${created.token}`)
    const viaBasic = await call(app, "/wa-api/me", { headers: { authorization: `Basic ${basic}` } })
    expect(viaBasic.status).toBe(200)
    const wrongUser = btoa(`other@example.com:${created.token}`)
    expect(
      (await call(app, "/wa-api/me", { headers: { authorization: `Basic ${wrongUser}` } })).status,
    ).toBe(401)

    const list = await json<Envelope<Array<Record<string, unknown>>>>(
      await call(app, "/wa-api/api-tokens", { cookie: admin }),
    )
    expect(list.data).toHaveLength(1)
    expect(list.data[0]?.lastUsedAt).toBeTruthy()
    expect(list.data[0]).not.toHaveProperty("tokenHash")
    expect(list.data[0]).not.toHaveProperty("token")

    const revoked = await call(app, `/wa-api/api-tokens/${created.id}`, {
      method: "DELETE",
      cookie: admin,
    })
    expect(revoked.status).toBe(200)
    expect((await call(app, "/wa-api/me", { headers: bearer(created.token) })).status).toBe(401)
  })

  it("rejects a tampered token and a bad Authorization header even with a session cookie", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const created = await createToken(app, admin, ["full"])
    const tampered = `${created.token.slice(0, -2)}xx`
    expect((await call(app, "/wa-api/me", { headers: bearer(tampered) })).status).toBe(401)
    expect(
      (await call(app, "/wa-api/me", { cookie: admin, headers: bearer("wa_nonsense") })).status,
    ).toBe(401)
  })

  it("never grants more than the user's role, whatever the scope", async () => {
    db = await open()
    const app = withProbe((await openAuthApp(db)).app)
    const admin = await signUp(app, "admin@example.com")
    await openRegistration(db, "editor")
    const editor = await signUp(app, "editor@example.com")

    const editorFull = await createToken(app, editor, ["full"])
    const caps = await json<Envelope<{ capabilities: string[] }>>(
      await call(app, "/wa-api/me", { headers: bearer(editorFull.token) }),
    )
    expect(caps.data.capabilities).toContain("content:edit_others")
    expect(caps.data.capabilities).not.toContain("settings:manage")
    expect(
      (await call(app, "/wa-api/probe/settings", { headers: bearer(editorFull.token) })).status,
    ).toBe(403)

    const adminContent = await createToken(app, admin, ["content"])
    expect(
      (await call(app, "/wa-api/probe/content", { headers: bearer(adminContent.token) })).status,
    ).toBe(200)
    expect(
      (await call(app, "/wa-api/probe/settings", { headers: bearer(adminContent.token) })).status,
    ).toBe(403)
  })

  it("does not let a token manage tokens and rejects unknown scopes", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const created = await createToken(app, admin, ["full"])
    const minted = await call(app, "/wa-api/api-tokens", {
      body: { name: "again", scopes: ["full"] },
      headers: bearer(created.token),
    })
    expect(minted.status).toBe(403)
    const invalid = await call(app, "/wa-api/api-tokens", {
      body: { name: "bad", scopes: ["root"] },
      cookie: admin,
    })
    expect(invalid.status).toBe(422)
  })
})
