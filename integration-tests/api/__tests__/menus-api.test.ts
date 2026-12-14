import { configureContent, resolveMenu, resolveMenuRef, type WaMenuItem } from "@wa/content"
import { ensureCoreContent } from "@wa/db"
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
  testPlatform,
} from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string; fields?: Record<string, string> }
}
interface ItemBody {
  id: string
  kind: string
  label: string
  parentId: string | null
  refGroup: string | null
  target: string | null
}
interface MenuBody {
  id: string
  name: string
  autoAddPages: boolean
  items: ItemBody[]
}

vi.setConfig({ testTimeout: 30_000 })

async function open(db: TestDb) {
  const { app } = await openAuthApp(db)
  await ensureCoreContent(db.database)
  const admin = await signUp(app, "admin@example.com")
  await openRegistration(db, "subscriber")
  const subscriber = await signUp(app, "reader@example.com")
  configureContent(() => testPlatform(db).platform)
  return { app, admin, subscriber }
}

async function data<T>(response: Promise<Response> | Response): Promise<T> {
  return (await json<Envelope<T>>(await response)).data
}

async function page(app: TestApp, cookie: string, title: string, publish = true) {
  const created = await data<{ id: string }>(
    call(app, "/wa-api/entries", { cookie, body: { collection: "pages", title } }),
  )
  if (publish) await call(app, `/wa-api/entries/${created.id}/publish`, { method: "POST", cookie })
  return created.id
}

const addItem = (app: TestApp, cookie: string, menu: string, body: Record<string, unknown>) =>
  call(app, `/wa-api/menus/${menu}/items`, { cookie, body })

const labels = (items: WaMenuItem[]): unknown[] =>
  items.map((item) => (item.children.length ? [item.label, labels(item.children)] : item.label))

await describeEachTarget("menus API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("builds a menu, saves its structure and resolves it at a location", async () => {
    db = await openDb()
    const { app, admin } = await open(db)
    const created = await call(app, "/wa-api/menus", { cookie: admin, body: { label: "Main Nav" } })
    expect(created.status).toBe(201)
    const menu = (await json<Envelope<MenuBody>>(created)).data
    expect(menu.name).toBe("main-nav")
    const duplicate = await call(app, "/wa-api/menus", {
      cookie: admin,
      body: { label: "Main Nav" },
    })
    expect(duplicate.status).toBe(409)

    const about = await page(app, admin, "About")
    const draft = await page(app, admin, "Hidden draft", false)
    const [term] = await db.all("SELECT id FROM terms WHERE slug = 'uncategorized'")
    const home = await data<ItemBody>(
      addItem(app, admin, menu.id, { kind: "custom", url: "/", label: "Home", openInNewTab: true }),
    )
    expect(home.target).toBe("_blank")
    const aboutItem = await data<ItemBody>(
      addItem(app, admin, menu.id, { kind: "entry", ref: about }),
    )
    expect(aboutItem.label).toBe("About")
    const team = await data<ItemBody>(
      addItem(app, admin, menu.id, {
        kind: "custom",
        url: "https://example.com/team",
        label: "Team",
      }),
    )
    const category = await data<ItemBody>(
      addItem(app, admin, menu.id, { kind: "term", ref: String(term?.id) }),
    )
    const hidden = await data<ItemBody>(addItem(app, admin, menu.id, { kind: "entry", ref: draft }))

    const bad = (body: Record<string, unknown>) => addItem(app, admin, menu.id, body)
    expect((await bad({ kind: "custom", url: "javascript:alert(1)", label: "x" })).status).toBe(422)
    expect((await bad({ kind: "custom", url: " JavaScript:alert(1)", label: "x" })).status).toBe(
      422,
    )
    expect((await bad({ kind: "custom", url: "/", label: "x", cssClasses: "a{b}" })).status).toBe(
      422,
    )
    const classes = await call(app, `/wa-api/menus/${menu.id}/items/${team.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { cssClasses: "font-bold md:px-2", label: "Our Team" },
    })
    expect(classes.status).toBe(200)

    const structure = (items: { id: string; parentId: string | null }[]) =>
      call(app, `/wa-api/menus/${menu.id}/structure`, {
        method: "PUT",
        cookie: admin,
        body: { items },
      })
    const tree = [
      { id: home.id, parentId: null },
      { id: aboutItem.id, parentId: null },
      { id: team.id, parentId: aboutItem.id },
      { id: hidden.id, parentId: null },
      { id: category.id, parentId: null },
    ]
    const saved = await data<MenuBody>(structure(tree))
    expect(saved.items.map((item) => item.id)).toEqual(tree.map((item) => item.id))
    expect(saved.items[2]?.parentId).toBe(aboutItem.id)
    const cycle = tree.map((item) =>
      item.id === aboutItem.id ? { ...item, parentId: team.id } : item,
    )
    expect((await structure(cycle)).status).toBe(422)

    const other = await data<MenuBody>(
      call(app, "/wa-api/menus", { cookie: admin, body: { label: "Other" } }),
    )
    const stranger = await data<ItemBody>(
      addItem(app, admin, other.id, { kind: "custom", url: "/x", label: "X" }),
    )
    const foreign = tree.map((item) =>
      item.id === team.id ? { ...item, parentId: stranger.id } : item,
    )
    expect((await structure(foreign)).status).toBe(422)

    const located = await call(app, "/wa-api/menus/locations", {
      method: "PUT",
      cookie: admin,
      body: { locations: { primary: menu.id, footer: null } },
    })
    expect(located.status).toBe(200)
    const locations = (
      await json<Envelope<{ locations: { location: string; menuId: string }[] }>>(located)
    ).data
    expect(locations.locations.find((item) => item.location === "primary")?.menuId).toBe(menu.id)
    expect(await resolveMenu("footer")).toBeNull()

    const resolved = await resolveMenu("primary")
    expect(await resolveMenuRef(menu.id)).toEqual(resolved)
    expect(labels(resolved?.items ?? [])).toEqual([
      "Home",
      ["About", ["Our Team"]],
      "Uncategorized",
    ])
    const [first, second, third] = resolved?.items ?? []
    expect(first?.target).toBe("_blank")
    expect(second?.href).toMatch(/^\/about\/?$/)
    expect(second?.children[0]).toMatchObject({
      href: "https://example.com/team",
      cssClasses: "font-bold md:px-2",
    })
    expect(third?.href).toMatch(/^\/category\/uncategorized\/?$/)

    // Deleting the menu empties the location.
    expect(
      (await call(app, `/wa-api/menus/${menu.id}`, { method: "DELETE", cookie: admin })).status,
    ).toBe(200)
    expect(await resolveMenu("primary")).toBeNull()
    expect(await resolveMenuRef(menu.id)).toBeNull()
  })

  it("adds new top-level pages to menus with auto add pages on", async () => {
    db = await openDb()
    const { app, admin } = await open(db)
    const menu = await data<MenuBody>(
      call(app, "/wa-api/menus", { cookie: admin, body: { label: "Pages" } }),
    )
    const settings = await data<MenuBody>(
      call(app, `/wa-api/menus/${menu.id}`, {
        method: "PATCH",
        cookie: admin,
        body: { autoAddPages: true },
      }),
    )
    expect(settings.autoAddPages).toBe(true)
    const parent = await page(app, admin, "Services")
    const child = await data<{ id: string }>(
      call(app, "/wa-api/entries", {
        cookie: admin,
        body: { collection: "pages", title: "Consulting", parentId: parent },
      }),
    )
    await call(app, `/wa-api/entries/${child.id}/publish`, { method: "POST", cookie: admin })
    const after = await data<MenuBody>(call(app, `/wa-api/menus/${menu.id}`, { cookie: admin }))
    expect(after.items.map((item) => item.label)).toEqual(["Services"])
    expect(after.items[0]?.refGroup).toBe(parent)
  })

  it("denies subscribers", async () => {
    db = await openDb()
    const { app, subscriber } = await open(db)
    expect((await call(app, "/wa-api/menus", { cookie: subscriber })).status).toBe(403)
    const create = await call(app, "/wa-api/menus", { cookie: subscriber, body: { label: "Nope" } })
    expect(create.status).toBe(403)
    expect((await call(app, "/wa-api/menus/locations", { cookie: subscriber })).status).toBe(403)
  })
})
