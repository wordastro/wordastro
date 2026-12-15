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
  error?: { code: string; message: string }
}

interface MediaItem {
  id: string
  filename: string
  mime: string
  width: number | null
  height: number | null
  alt: string | null
  meta: Record<string, unknown> | null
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
const b64 = () => Buffer.from(png(64, 64)).toString("base64")

const jsonReply = (data: unknown) =>
  new Response(JSON.stringify({ data }), {
    status: 200,
    headers: { "content-type": "application/json" },
  })

vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("AI image API", (openDb) => {
  let db: TestDb
  afterEach(async () => {
    vi.unstubAllGlobals()
    await db?.close()
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  it("generates and edits media through the provider and stores it in the library", async () => {
    db = await openDb()
    const dir = mkdtempSync(join(tmpdir(), "wa-ai-image-"))
    dirs.push(dir)
    const { app } = await openAuthApp(db, {
      secrets: { WA_AI_9ROUTER_KEY: "test-key", WA_AI_IMAGE_MODEL: "test-image" },
      storage: createLocalStorage({ kind: "local", dir }),
    })
    const admin = await signUp(app, "admin@example.com")
    await openRegistration(db, "subscriber")
    const subscriber = await signUp(app, "reader@example.com")

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith("/images/generations")) {
        return jsonReply([{ b64_json: b64(), revised_prompt: "A vivid cat" }])
      }
      if (url.endsWith("/images/edits")) {
        return jsonReply([{ b64_json: b64() }])
      }
      throw new Error(`unexpected fetch ${url}`)
    })
    vi.stubGlobal("fetch", fetchMock)

    expect(
      (
        await call(app, "/wa-api/media/generate", {
          cookie: subscriber,
          body: { prompt: "Nope" },
        })
      ).status,
    ).toBe(403)

    const generated = await call(app, "/wa-api/media/generate", {
      cookie: admin,
      body: { prompt: "A cat", style: "vivid", aspectRatio: "16:9", alt: "Cat portrait" },
    })
    expect(generated.status, await generated.clone().text()).toBe(201)
    const result = (
      await json<Envelope<{ items: MediaItem[]; model: string; provider: string }>>(generated)
    ).data
    expect(result).toMatchObject({ model: "test-image", provider: "9router" })
    expect(result.items[0]).toMatchObject({
      mime: "image/png",
      alt: "Cat portrait",
      width: 64,
      height: 64,
      meta: {
        ai_generated: true,
        ai_prompt: "A cat",
        ai_model: "test-image",
        ai_revised_prompt: "A vivid cat",
      },
    })
    const firstCall = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(firstCall[0]).toBe("http://127.0.0.1:20128/v1/images/generations")
    expect(JSON.parse(String(firstCall[1].body))).toMatchObject({
      model: "test-image",
      prompt: "A cat",
      n: 1,
      size: "1536x1024",
      style: "vivid",
      response_format: "b64_json",
    })
    expect(new Headers(firstCall[1].headers).get("authorization")).toBe("Bearer test-key")

    const sourceId = result.items[0]?.id ?? ""
    const edited = await call(app, `/wa-api/media/${sourceId}/edit`, {
      cookie: admin,
      body: { prompt: "Make it blue" },
    })
    expect(edited.status, await edited.clone().text()).toBe(201)
    const editResult = (await json<Envelope<{ items: MediaItem[] }>>(edited)).data
    expect(editResult.items[0]).toMatchObject({
      mime: "image/png",
      alt: "Cat portrait",
      meta: { ai_generated: true, ai_edited_from: sourceId, ai_prompt: "Make it blue" },
    })
    const editCall = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    expect(editCall[0]).toBe("http://127.0.0.1:20128/v1/images/edits")
    const form = editCall[1].body as FormData
    expect(form).toBeInstanceOf(FormData)
    expect(form.get("prompt")).toBe("Make it blue")
    expect(form.get("model")).toBe("test-image")
    expect(form.get("image")).toBeInstanceOf(File)

    const rows = await db.all("SELECT id FROM media ORDER BY created_at")
    expect(rows).toHaveLength(2)
  })

  it("returns a clear error when no AI provider is configured", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const response = await call(app, "/wa-api/media/generate", {
      cookie: admin,
      body: { prompt: "A dog" },
    })
    expect(response.status).toBe(503)
    expect((await json<Envelope<unknown>>(response)).error?.code).toBe("AI_NOT_CONFIGURED")
  })
})
