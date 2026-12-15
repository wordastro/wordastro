import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, expect, it, vi } from "vitest"
import { createLocalStorage } from "../../../packages/platform/src/node/storage-local.ts"
import {
  call,
  describeEachTarget,
  json,
  openAuthApp,
  openRegistration,
  signUp,
  type TestDb,
} from "../../helpers"

interface Envelope<T> {
  data: T
  error?: { code: string; fields?: Record<string, string> }
}

function png(width: number, height: number): Uint8Array {
  const out = new Uint8Array(33)
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  const view = new DataView(out.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return out
}

const dirs: string[] = []

vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("media from URL API", (openDb) => {
  let db: TestDb
  afterEach(async () => {
    vi.unstubAllGlobals()
    await db?.close()
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  it("imports a public image URL and rejects private or non-image URLs", async () => {
    db = await openDb()
    const dir = mkdtempSync(join(tmpdir(), "wa-media-url-"))
    dirs.push(dir)
    const { app } = await openAuthApp(db, {
      storage: createLocalStorage({ kind: "local", dir }),
    })
    const admin = await signUp(app, "admin@example.com")
    await openRegistration(db, "subscriber")
    const subscriber = await signUp(app, "reader@example.com")

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === "https://cdn.example.com/photos/cat.png") {
        return new Response(png(64, 64) as unknown as BodyInit, {
          status: 200,
          headers: { "content-type": "image/png", "content-length": "33" },
        })
      }
      if (url === "https://cdn.example.com/redirect.png") {
        return new Response(null, { status: 302, headers: { location: "http://127.0.0.1/x.png" } })
      }
      if (url === "https://cdn.example.com/page") {
        return new Response("<html>", { status: 200, headers: { "content-type": "text/html" } })
      }
      throw new Error(`unexpected fetch ${url}`)
    })
    vi.stubGlobal("fetch", fetchMock)

    expect(
      (
        await call(app, "/wa-api/media/from-url", {
          cookie: subscriber,
          body: { url: "https://cdn.example.com/photos/cat.png" },
        })
      ).status,
    ).toBe(403)

    const imported = await call(app, "/wa-api/media/from-url", {
      cookie: admin,
      body: { url: "https://cdn.example.com/photos/cat.png", alt: "Remote cat" },
    })
    expect(imported.status, await imported.clone().text()).toBe(201)
    const item = (
      await json<
        Envelope<{
          filename: string
          mime: string
          width: number
          alt: string
          meta: Record<string, unknown>
        }>
      >(imported)
    ).data
    expect(item).toMatchObject({
      mime: "image/png",
      width: 64,
      alt: "Remote cat",
      meta: { source_url: "https://cdn.example.com/photos/cat.png" },
    })
    expect(item.filename).toMatch(/^imported-[0-9a-z]+\.png$/)

    const callsBefore = fetchMock.mock.calls.length
    for (const url of [
      "http://127.0.0.1/a.png",
      "http://localhost/a.png",
      "https://169.254.169.254/latest/meta-data",
      "https://[::1]/a.png",
      "file:///etc/passwd",
      "https://example.com:8080/a.png",
    ]) {
      const blocked = await call(app, "/wa-api/media/from-url", {
        cookie: admin,
        body: { url },
      })
      expect(blocked.status, url).toBe(422)
    }
    expect(fetchMock.mock.calls.length).toBe(callsBefore)

    const redirected = await call(app, "/wa-api/media/from-url", {
      cookie: admin,
      body: { url: "https://cdn.example.com/redirect.png" },
    })
    expect(redirected.status).toBe(422)
    expect(fetchMock.mock.calls.length).toBe(callsBefore + 1)

    const notImage = await call(app, "/wa-api/media/from-url", {
      cookie: admin,
      body: { url: "https://cdn.example.com/page" },
    })
    expect(notImage.status).toBe(422)
  })
})
