import { serveComponentAsset } from "@wa/core"
import { afterEach, expect, it, vi } from "vitest"
import {
  call,
  describeEachTarget,
  json,
  openAuthApp,
  openRegistration,
  signUp,
  type TestDb,
  testPlatform,
} from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string; fields?: Record<string, string> }
}

interface ComponentBody {
  name: string
  version: number
  hash: string
  assets: { path: string; size: number; contentType: string }[]
  document?: { body: unknown[] }
}

interface PushBody {
  component: ComponentBody
  unchanged: boolean
}

const document = (text = "Hello") => ({
  version: 1,
  props: [{ name: "title", type: "string", required: true }],
  bindings: [{ prop: "title", local: "title" }],
  slots: [],
  assets: [],
  body: [
    {
      t: "el",
      tag: "h2",
      attrs: [],
      children: [{ t: "text", v: text }],
    },
  ],
})

vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("components API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("pushes versioned template documents and serves immutable assets", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    await openRegistration(db, "subscriber")
    const subscriber = await signUp(app, "reader@example.com")

    const body = {
      name: "site/Price",
      label: "Price card",
      document: document(),
      sourceHash: "src-1",
      assets: [{ path: "client.js", content: "console.log('hi')" }],
    }
    const created = await call(app, "/wa-api/components", { cookie: admin, body })
    expect(created.status).toBe(201)
    const pushed = (await json<Envelope<PushBody>>(created)).data
    expect(pushed.unchanged).toBe(false)
    const first = pushed.component
    expect(first).toMatchObject({ name: "site/Price", version: 1 })
    expect(first.hash).toMatch(/^[0-9a-f]{12}$/)
    expect(first.assets).toEqual([
      { path: "client.js", size: 17, contentType: "text/javascript; charset=utf-8" },
    ])

    // A second push with the same document and assets is idempotent.
    const same = await call(app, "/wa-api/components", { cookie: admin, body })
    expect(same.status).toBe(201)
    const sameBody = (await json<Envelope<PushBody>>(same)).data
    expect(sameBody.unchanged).toBe(true)
    expect(sameBody.component).toMatchObject({ version: 1, hash: first.hash })

    // A changed document bumps the version and keeps the previous version in history.
    const changed = await call(app, "/wa-api/components", {
      cookie: admin,
      body: { ...body, document: document("Updated") },
    })
    expect(changed.status).toBe(201)
    const changedBody = (await json<Envelope<PushBody>>(changed)).data
    expect(changedBody.unchanged).toBe(false)
    const second = changedBody.component
    expect(second.version).toBe(2)
    expect(second.hash).not.toBe(first.hash)
    const versions = await db.all(
      "SELECT version FROM component_versions WHERE component_name = ? ORDER BY version",
      ["site/Price"],
    )
    expect(versions.map((row) => Number(row.version))).toEqual([1, 2])

    const detail = await call(app, "/wa-api/components/site/Price", { cookie: admin })
    expect(detail.status).toBe(200)
    expect((await json<Envelope<ComponentBody>>(detail)).data.document?.body).toHaveLength(1)

    const list = await call(app, "/wa-api/components", { cookie: admin })
    expect(list.status).toBe(200)
    expect((await json<Envelope<ComponentBody[]>>(list)).data.map((item) => item.name)).toEqual([
      "site/Price",
    ])

    const platform = testPlatform(db).platform
    const asset = await serveComponentAsset(platform, `site/Price@${first.hash}/client.js`)
    expect(asset.status).toBe(200)
    expect(asset.headers.get("content-type")).toContain("text/javascript")
    expect(asset.headers.get("cache-control")).toContain("immutable")
    expect(await asset.text()).toBe("console.log('hi')")
    expect((await serveComponentAsset(platform, "site/Price@000000000000/client.js")).status).toBe(
      404,
    )
    expect((await serveComponentAsset(platform, `site/Price@${first.hash}/../x.js`)).status).toBe(
      404,
    )

    const invalid = await call(app, "/wa-api/components", {
      cookie: admin,
      body: { name: "site/Broken", document: { version: 1 } },
    })
    expect(invalid.status).toBe(422)
    const invalidBody = await json<Envelope>(invalid)
    expect(
      Object.keys(invalidBody.error?.fields ?? {}).some((key) => key.startsWith("document")),
    ).toBe(true)
    expect(
      (
        await call(app, "/wa-api/components", {
          cookie: admin,
          body: { name: "core/Nope", document: document() },
        })
      ).status,
    ).toBe(422)
    expect((await call(app, "/wa-api/components", { cookie: subscriber, body })).status).toBe(403)
  })
})
