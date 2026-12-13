import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createApp, serveMedia } from "@wa/core"
import { migrate } from "@wa/db"
import { afterEach, expect, it, vi } from "vitest"
import { createLocalStorage } from "../../../packages/platform/src/node/storage-local.ts"
import {
  call,
  describeEachTarget,
  insertRows,
  json,
  openRegistration,
  SITE,
  signUp,
  type TestApp,
  type TestDb,
  testPlatform,
} from "../../helpers"

interface Item {
  id: string
  filename: string
  storageKey: string
  mime: string
  width: number | null
  height: number | null
  alt: string | null
  url: string
}
interface Envelope<T> {
  data: T
  error?: { code: string }
}

vi.setConfig({ testTimeout: 30_000 })

function png(width: number, height: number): Uint8Array {
  const out = new Uint8Array(33)
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  const view = new DataView(out.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return out
}

function upload(app: TestApp, cookie: string, name: string, data: Uint8Array, type = "image/png") {
  const form = new FormData()
  form.append("file", new File([data as BlobPart], name, { type }))
  return app.request(`${SITE}/wa-api/media`, {
    method: "POST",
    headers: { cookie, "x-wa-request": "1", "x-forwarded-for": "203.0.113.1" },
    body: form,
  })
}

const dirs: string[] = []

async function open(db: TestDb) {
  await migrate(db.database)
  const dir = mkdtempSync(join(tmpdir(), "wa-media-"))
  dirs.push(dir)
  const { platform } = testPlatform(db, { storage: createLocalStorage({ kind: "local", dir }) })
  const app = createApp(platform, "node", { siteUrl: SITE })
  const admin = await signUp(app, "admin@example.com")
  await openRegistration(db, "subscriber")
  const subscriber = await signUp(app, "reader@example.com")
  const author = await signUp(app, "writer@example.com")
  await db.all("UPDATE user SET role = 'author' WHERE email = ?", ["writer@example.com"])
  return { app, platform, admin, author, subscriber }
}

const list = async (app: TestApp, cookie: string, query = "") =>
  (
    await json<Envelope<{ items: Item[]; total: number }>>(
      await call(app, `/wa-api/media${query}`, { cookie }),
    )
  ).data

await describeEachTarget("media API", (openDb) => {
  let db: TestDb
  afterEach(async () => {
    await db?.close()
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  it("uploads, validates, lists, edits, serves and deletes", async () => {
    db = await openDb()
    const { app, platform, admin, author, subscriber } = await open(db)

    expect((await upload(app, subscriber, "a.png", png(1, 1))).status).toBe(403)

    const created = await upload(app, admin, "../../etc/Photo.png", png(640, 480))
    expect(created.status).toBe(201)
    const item = (await json<Envelope<Item>>(created)).data
    expect(item).toMatchObject({
      filename: "Photo.png",
      mime: "image/png",
      width: 640,
      height: 480,
    })
    expect(item.storageKey).not.toContain("..")
    expect(item.storageKey).toMatch(/^\d{4}\/\d{2}\/[0-9a-z]+-Photo\.png$/)

    // The client type is ignored: the bytes decide.
    const fake = await upload(app, admin, "fake.png", new TextEncoder().encode("<svg/>"))
    expect(fake.status).toBe(422)
    expect((await upload(app, admin, "x.svg", new TextEncoder().encode("<svg/>"))).status).toBe(422)
    expect((await upload(app, admin, "run.html", new TextEncoder().encode("hi"))).status).toBe(422)

    await insertRows(db, "options", [{ key: "site:max_upload_size", value: "100", autoload: 1 }])
    expect((await upload(app, admin, "big.png", png(1, 1).slice(0, 33))).status).toBe(201)
    const big = new Uint8Array(500)
    big.set(png(2, 2))
    expect((await upload(app, admin, "big.png", big)).status).toBe(413)
    await db.all("DELETE FROM options WHERE key = 'site:max_upload_size'")

    const doc = await upload(app, author, "notes.txt", new TextEncoder().encode("hello"), "x/y")
    expect((await json<Envelope<Item>>(doc)).data.mime).toBe("text/plain")

    expect((await list(app, admin)).total).toBe(3)
    expect((await list(app, admin, "?type=images")).total).toBe(2)
    expect((await list(app, admin, "?type=documents")).total).toBe(1)
    expect((await list(app, author, "?type=mine")).items.map((i) => i.filename)).toEqual([
      "notes.txt",
    ])
    expect((await list(app, admin, "?s=photo")).items.map((i) => i.id)).toEqual([item.id])
    expect((await list(app, admin, "?s=%25")).total).toBe(0)
    expect((await call(app, "/wa-api/media", { cookie: subscriber })).status).toBe(403)

    const patched = await call(app, `/wa-api/media/${item.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { alt: "A wombat", caption: "Night" },
    })
    expect((await json<Envelope<Item>>(patched)).data.alt).toBe("A wombat")
    // An author may not edit or delete someone else's file.
    const denied = await call(app, `/wa-api/media/${item.id}`, {
      method: "PATCH",
      cookie: author,
      body: { alt: "x" },
    })
    expect(denied.status).toBe(403)
    expect(
      (await call(app, `/wa-api/media/${item.id}`, { method: "DELETE", cookie: author })).status,
    ).toBe(403)

    const served = await serveMedia(platform, item.storageKey)
    expect(served.status).toBe(200)
    expect(served.headers.get("content-type")).toBe("image/png")
    expect(served.headers.get("x-content-type-options")).toBe("nosniff")
    expect((await serveMedia(platform, "2020/01/unknown.png")).status).toBe(404)

    const removed = await call(app, `/wa-api/media/${item.id}`, { method: "DELETE", cookie: admin })
    expect(removed.status).toBe(200)
    expect(await platform.storage.head(item.storageKey)).toBeNull()
    expect((await call(app, `/wa-api/media/${item.id}`, { cookie: admin })).status).toBe(404)
  })
})
