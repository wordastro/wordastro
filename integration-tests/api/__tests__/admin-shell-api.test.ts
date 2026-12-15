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

interface MenuItem {
  id: string
  href: string
  children?: MenuItem[]
}

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string; fields?: Record<string, string> }
}

interface ManifestBody {
  siteName: string
  user: { email: string; role: string }
  menu: MenuItem[]
  newItems: MenuItem[]
}

// scrypt password hashing on Miniflare D1 is slow when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30_000 })

/** Admin, author and subscriber sessions on one app with a `posts` collection. */
async function threeRoles(db: TestDb, app: TestApp) {
  const admin = await signUp(app, "admin@example.com")
  const collection = await call(app, "/wa-api/collections", {
    cookie: admin,
    body: { slug: "posts", label: "Posts", labelSingular: "Post" },
  })
  expect(collection.status).toBe(201)
  await openRegistration(db, "subscriber")
  const subscriber = await signUp(app, "reader@example.com")
  const author = await signUp(app, "writer@example.com")
  await db.all("UPDATE user SET role = 'author' WHERE email = ?", ["writer@example.com"])
  return { admin, author, subscriber }
}

async function manifest(app: TestApp, cookie: string) {
  const response = await call(app, "/wa-api/manifest", { cookie })
  expect(response.status).toBe(200)
  return (await json<Envelope<ManifestBody>>(response)).data
}

const ids = (items: MenuItem[]) => items.map((item) => item.id)

await describeEachTarget("admin shell API", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("filters the manifest menu by the caller's capabilities", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const { admin, author, subscriber } = await threeRoles(db, app)

    expect((await call(app, "/wa-api/manifest")).status).toBe(401)

    const forAdmin = await manifest(app, admin)
    expect(forAdmin.user).toMatchObject({ email: "admin@example.com", role: "administrator" })
    expect(forAdmin.siteName).toBe("WordAstro")
    expect(ids(forAdmin.menu)).toEqual([
      "dashboard",
      "posts",
      "media",
      "custom-fields",
      "comments",
      "appearance",
      "users",
      "tools",
      "settings",
    ])
    const settings = forAdmin.menu.find((item) => item.id === "settings")
    expect(settings?.children?.[0]?.href).toBe("/wa-admin/settings/general")
    expect(ids(forAdmin.newItems)).toEqual(["new-posts"])

    const forAuthor = await manifest(app, author)
    expect(forAuthor.user.role).toBe("author")
    expect(ids(forAuthor.menu)).toEqual(["dashboard", "posts", "media", "tools", "profile"])

    const forSubscriber = await manifest(app, subscriber)
    expect(ids(forSubscriber.menu)).toEqual(["dashboard", "profile"])
    expect(forSubscriber.newItems).toEqual([])
  })

  it("lets only settings managers read and write site options", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const { admin, author } = await threeRoles(db, app)

    expect((await call(app, "/wa-api/options")).status).toBe(401)
    const denied = await call(app, "/wa-api/options", {
      method: "PATCH",
      cookie: author,
      body: { "site:blogname": "Nope" },
    })
    expect(denied.status).toBe(403)
    expect((await call(app, "/wa-api/options", { cookie: author })).status).toBe(403)

    const saved = await call(app, "/wa-api/options", {
      method: "PATCH",
      cookie: admin,
      body: { "site:blogname": "Shell Site", "site:start_of_week": 1 },
    })
    expect(saved.status).toBe(200)
    expect((await json<Envelope>(saved)).data).toEqual({
      "site:blogname": "Shell Site",
      "site:start_of_week": 1,
    })

    const notSite = await call(app, "/wa-api/options", {
      method: "PATCH",
      cookie: admin,
      body: { "wa:preview_secret": "stolen" },
    })
    expect(notSite.status).toBe(422)
    expect((await json<Envelope>(notSite)).error?.code).toBe("VALIDATION_ERROR")

    const csrf = await call(app, "/wa-api/options", {
      method: "PATCH",
      cookie: admin,
      csrf: false,
      body: { "site:blogname": "Forged" },
    })
    expect(csrf.status).toBe(403)

    const one = await call(app, "/wa-api/options?keys=site:blogname", { cookie: admin })
    expect((await json<Envelope>(one)).data).toEqual({ "site:blogname": "Shell Site" })
    const all = await json<Envelope>(await call(app, "/wa-api/options", { cookie: admin }))
    expect(all.data).toMatchObject({ "site:blogname": "Shell Site", "site:start_of_week": 1 })
    expect(Object.keys(all.data).every((key) => key.startsWith("site:"))).toBe(true)

    expect((await manifest(app, admin)).siteName).toBe("Shell Site")
  })
})
