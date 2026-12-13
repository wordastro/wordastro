import { ensureCoreContent } from "@wa/db"
import { afterEach, expect, it, vi } from "vitest"
import {
  call,
  describeEachTarget,
  insertRows,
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
interface UserBody {
  id: string
  username: string
  role: string
  displayName: string
  posts: number
}
interface PageBody {
  items: UserBody[]
  total: number
  counts: Record<string, number>
}

vi.setConfig({ testTimeout: 30_000 })

async function data<T>(response: Promise<Response> | Response): Promise<T> {
  return (await json<Envelope<T>>(await response)).data
}

async function open(db: TestDb, mail = false) {
  const { app, sent } = await openAuthApp(db, { mail })
  await ensureCoreContent(db.database)
  const admin = await signUp(app, "admin@example.com")
  await openRegistration(db, "editor")
  const editor = await signUp(app, "editor@example.com", "203.0.113.2")
  return { app, admin, editor, sent }
}

function addUser(app: TestApp, cookie: string, body: Record<string, unknown>) {
  return call(app, "/wa-api/users", {
    cookie,
    body: { email: `${body.username}@example.com`, password: PASSWORD, role: "author", ...body },
  })
}

async function signIn(app: TestApp, email: string, password = PASSWORD, ip = "198.51.100.9") {
  const response = await call(app, "/wa-api/auth/sign-in/email", {
    body: { email, password },
    ip,
  })
  return response.status === 200 ? sessionCookie(response) : null
}

await describeEachTarget("users API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("creates users with strong passwords and unique names", async () => {
    db = await openDb()
    const { app, admin, editor } = await open(db)
    const weak = await addUser(app, admin, { username: "weak", password: "password1" })
    expect(weak.status).toBe(422)
    expect((await json<Envelope>(weak)).error?.fields?.password).toBeTruthy()
    const created = await addUser(app, admin, {
      username: "ayla",
      firstName: "Ayla",
      lastName: "K",
    })
    expect(created.status).toBe(201)
    const ayla = (await json<Envelope<UserBody>>(created)).data
    expect(ayla).toMatchObject({ username: "ayla", role: "author", displayName: "Ayla K" })
    expect(JSON.stringify(ayla)).not.toContain(PASSWORD)
    const sameEmail = await addUser(app, admin, { username: "other", email: "ayla@example.com" })
    expect(sameEmail.status).toBe(409)
    const sameName = await addUser(app, admin, { username: "AYLA", email: "x@example.com" })
    expect(sameName.status).toBe(409)
    expect(await signIn(app, "ayla@example.com")).toBeTruthy()
    // Editors cannot manage users.
    expect((await call(app, "/wa-api/users", { cookie: editor })).status).toBe(403)
    expect((await addUser(app, editor, { username: "nope" })).status).toBe(403)
  })

  it("lists by role tab and search, and changes roles in bulk", async () => {
    db = await openDb()
    const { app, admin } = await open(db)
    const one = await data<UserBody>(addUser(app, admin, { username: "one" }))
    const two = await data<UserBody>(addUser(app, admin, { username: "two" }))
    const all = await data<PageBody>(call(app, "/wa-api/users", { cookie: admin }))
    expect(all.counts).toMatchObject({ all: 4, administrator: 1, editor: 1, author: 2 })
    const authors = await data<PageBody>(call(app, "/wa-api/users?role=author", { cookie: admin }))
    expect(authors.items.map((row) => row.username).sort()).toEqual(["one", "two"])
    const found = await data<PageBody>(call(app, "/wa-api/users?s=tw", { cookie: admin }))
    expect(found.items.map((row) => row.id)).toEqual([two.id])
    const changed = await call(app, "/wa-api/users/role", {
      cookie: admin,
      body: { ids: [one.id, two.id], role: "editor" },
    })
    expect(await data(changed)).toEqual({ count: 2 })
    const after = await data<PageBody>(call(app, "/wa-api/users", { cookie: admin }))
    expect(after.counts).toMatchObject({ editor: 3 })
    expect(after.counts.author).toBeUndefined()
  })

  it("protects the last administrator and refuses roles above your own", async () => {
    db = await openDb()
    const { app, admin } = await open(db)
    const caps = [
      "content:read_drafts",
      "users:list",
      "users:edit",
      "users:promote",
      "users:delete",
    ]
    const now = new Date().toISOString()
    await insertRows(db, "roles", [
      {
        name: "manager",
        label: "Manager",
        level: 40,
        capabilities: JSON.stringify(caps),
        created_at: now,
        updated_at: now,
      },
    ])
    await data(addUser(app, admin, { username: "boss", role: "manager" }))
    const boss = (await signIn(app, "boss@example.com")) ?? ""
    const adminId = (
      await data<{ user: { id: string } }>(call(app, "/wa-api/me", { cookie: admin }))
    ).user.id
    const demote = await call(app, "/wa-api/users/role", {
      cookie: boss,
      body: { ids: [adminId], role: "editor" },
    })
    expect((await json<Envelope>(demote)).error?.code).toBe("LAST_ADMINISTRATOR")
    const remove = await call(app, "/wa-api/users/delete", {
      cookie: boss,
      body: { ids: [adminId] },
    })
    expect((await json<Envelope>(remove)).error?.code).toBe("LAST_ADMINISTRATOR")
    const users = await data<PageBody>(call(app, "/wa-api/users?role=editor", { cookie: boss }))
    const raise = await call(app, "/wa-api/users/role", {
      cookie: boss,
      body: { ids: users.items.map((row) => row.id), role: "administrator" },
    })
    expect(raise.status).toBe(403)
    const own = await call(app, "/wa-api/users/role", {
      cookie: admin,
      body: { ids: [adminId], role: "editor" },
    })
    expect((await json<Envelope>(own)).error?.code).toBe("OWN_ROLE")
  })

  it("deletes a user and attributes their entries to another user", async () => {
    db = await openDb()
    const { app, admin } = await open(db)
    const writer = await data<UserBody>(addUser(app, admin, { username: "writer" }))
    const cookie = (await signIn(app, "writer@example.com")) ?? ""
    const entry = await data<{ id: string }>(
      call(app, "/wa-api/entries", { cookie, body: { collection: "posts", title: "Mine" } }),
    )
    const adminId = (
      await data<{ user: { id: string } }>(call(app, "/wa-api/me", { cookie: admin }))
    ).user.id
    const self = await call(app, "/wa-api/users/delete", {
      cookie: admin,
      body: { ids: [adminId] },
    })
    expect((await json<Envelope>(self)).error?.code).toBe("CANNOT_DELETE_SELF")
    const orphan = await call(app, "/wa-api/users/delete", {
      cookie: admin,
      body: { ids: [writer.id] },
    })
    expect(orphan.status).toBe(422)
    const done = await call(app, "/wa-api/users/delete", {
      cookie: admin,
      body: { ids: [writer.id], reassignTo: adminId },
    })
    expect(await data(done)).toEqual({ count: 1 })
    const [row] = await db.all("SELECT author_id FROM entries WHERE id = ?", [entry.id])
    expect(row?.author_id).toBe(adminId)
    expect(await db.all("SELECT id FROM user WHERE id = ?", [writer.id])).toEqual([])
    expect((await call(app, "/wa-api/me", { cookie })).status).toBe(401)
  })

  it("sends a password reset as a one-time link without mail", async () => {
    db = await openDb()
    const { app, admin } = await open(db)
    const user = await data<UserBody>(addUser(app, admin, { username: "lost" }))
    const reset = await data<{ sent: boolean; link: string }>(
      call(app, `/wa-api/users/${user.id}/password-reset`, { cookie: admin, method: "POST" }),
    )
    expect(reset.sent).toBe(false)
    const token = new URL(reset.link).searchParams.get("token")
    const newPassword = "brand-new-passphrase-42"
    const body = { token, newPassword }
    expect((await call(app, "/wa-api/auth/reset-password", { body })).status).toBe(200)
    expect((await call(app, "/wa-api/auth/reset-password", { body })).status).toBe(400)
    expect(await signIn(app, "lost@example.com", newPassword)).toBeTruthy()
  })

  it("mails the password reset link when mail is configured", async () => {
    db = await openDb()
    const { app, admin, sent } = await open(db, true)
    const user = await data<UserBody>(addUser(app, admin, { username: "mailed" }))
    const reset = await data<{ sent: boolean; link?: string }>(
      call(app, `/wa-api/users/${user.id}/password-reset`, { cookie: admin, method: "POST" }),
    )
    expect(reset).toEqual({ sent: true })
    expect(sent.at(-1)?.text).toContain("/wa-admin/reset-password?token=")
  })
})
