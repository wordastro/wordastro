import { afterEach, expect, it, vi } from "vitest"
import {
  call,
  describeEachTarget,
  json,
  openAuthApp,
  openRegistration,
  signUp,
  type TestDb,
} from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string; fields?: Record<string, string> }
}

interface GroupBody {
  key: string
  title: string
  active: boolean
  revision: number
  fields: { name: string; key: string; type: string }[]
}

const fieldsList = [
  { name: "price", label: "Price", type: "number", required: true },
  {
    name: "size",
    label: "Size",
    type: "select",
    options: ["small", "large"],
  },
  {
    name: "notes",
    label: "Notes",
    type: "textarea",
    instructions: "Shown on the menu",
    wrapper: { width: 50, class: "mt-2", id: "notes-wrap" },
  },
]

vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("field groups API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("mirrors postType groups into collection fields and validates entry data", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    await openRegistration(db, "subscriber")
    const subscriber = await signUp(app, "reader@example.com")

    const collection = await call(app, "/wa-api/collections", {
      cookie: admin,
      body: { slug: "posts", label: "Posts", labelSingular: "Post" },
    })
    expect(collection.status).toBe(201)

    const created = await call(app, "/wa-api/plugins/custom-fields/field-groups", {
      cookie: admin,
      body: {
        title: "Dish details",
        active: true,
        location: [[{ param: "postType", operator: "==", value: "posts" }]],
        fields: fieldsList,
      },
    })
    expect(created.status).toBe(201)
    const group = (await json<Envelope<GroupBody>>(created)).data
    expect(group.key).toMatch(/^group_[0-9a-f]{13}$/)
    expect(group.fields.every((field) => /^field_[0-9a-f]{13}$/.test(field.key))).toBe(true)

    const loaded = await call(app, "/wa-api/collections/posts", { cookie: admin })
    const fields = (
      await json<
        Envelope<{
          fields: {
            slug: string
            required: boolean
            validation: { options?: string[] } | null
            instructions: string | null
            wrapper: { width?: number; class?: string; id?: string } | null
          }[]
        }>
      >(loaded)
    ).data.fields
    expect(fields.map((field) => field.slug)).toEqual(["price", "size", "notes"])
    expect(fields[0]).toMatchObject({ slug: "price", required: true })
    expect(fields[1]?.validation?.options).toEqual(["small", "large"])
    expect(fields[2]?.instructions).toBe("Shown on the menu")
    expect(fields[2]?.wrapper).toEqual({ width: 50, class: "mt-2", id: "notes-wrap" })

    const entry = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: {
        collection: "posts",
        title: "Soup",
        contentFormat: "markdown",
        data: { price: 12, size: "large", notes: "Hot" },
      },
    })
    expect(entry.status, await entry.text()).toBe(201)
    const invalid = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: {
        collection: "posts",
        title: "Bad",
        contentFormat: "markdown",
        data: { price: 12, size: "huge" },
      },
    })
    expect(invalid.status).toBe(422)

    const updated = await call(app, `/wa-api/plugins/custom-fields/field-groups/${group.key}`, {
      method: "PATCH",
      cookie: admin,
      body: { title: "Menu details", active: false },
    })
    expect(updated.status).toBe(200)
    expect((await json<Envelope<GroupBody>>(updated)).data).toMatchObject({
      title: "Menu details",
      active: false,
      revision: 2,
    })
    const afterDisable = await call(app, "/wa-api/collections/posts", { cookie: admin })
    expect((await json<Envelope<{ fields: unknown[] }>>(afterDisable)).data.fields).toHaveLength(0)

    expect(
      (
        await call(app, "/wa-api/plugins/custom-fields/field-groups", {
          cookie: subscriber,
          body: { title: "Nope" },
        })
      ).status,
    ).toBe(403)
    const listed = await call(app, "/wa-api/plugins/custom-fields/field-groups", { cookie: admin })
    expect(
      (await json<Envelope<{ items: GroupBody[] }>>(listed)).data.items.map((item) => item.key),
    ).toEqual([group.key])
    const duplicated = await call(
      app,
      `/wa-api/plugins/custom-fields/field-groups/${group.key}/duplicate`,
      { cookie: admin, body: {} },
    )
    expect(duplicated.status).toBe(201)
    const copy = (await json<Envelope<GroupBody>>(duplicated)).data
    expect(copy.title).toBe("Menu details copy")
    expect(copy.active).toBe(false)
    expect(copy.key).not.toBe(group.key)
    expect(copy.fields.map((field) => field.name)).toEqual(["price", "size", "notes"])
    expect(copy.fields.every((field) => field.key !== group.fields[0]?.key)).toBe(true)

    const exported = await call(app, "/wa-api/plugins/custom-fields/field-groups/export", {
      cookie: admin,
    })
    expect(exported.status).toBe(200)
    const exportedGroups = (
      await json<Envelope<{ key: string; title: string; fields: { name: string }[] }[]>>(exported)
    ).data
    const exportedGroup = exportedGroups.find((item) => item.key === group.key)
    expect(exportedGroup?.title).toBe("Menu details")
    expect(exportedGroup?.fields.map((field) => field.name)).toEqual(["price", "size", "notes"])

    const imported = await call(app, "/wa-api/plugins/custom-fields/field-groups/import", {
      cookie: admin,
      body: {
        groups: exportedGroups.map((item) => ({ ...item, title: `${item.title} imported` })),
      },
    })
    expect(imported.status, await imported.clone().text()).toBe(200)
    const importedBody = (await json<Envelope<{ updated: number; created: number }>>(imported)).data
    expect(importedBody.updated).toBe(exportedGroups.length)
    expect(importedBody.created).toBe(0)

    const removed = await call(app, `/wa-api/plugins/custom-fields/field-groups/${group.key}`, {
      method: "DELETE",
      cookie: admin,
    })
    expect(removed.status).toBe(200)
    expect(
      (
        await call(app, `/wa-api/plugins/custom-fields/field-groups/${group.key}`, {
          cookie: admin,
        })
      ).status,
    ).toBe(404)
  })
})
