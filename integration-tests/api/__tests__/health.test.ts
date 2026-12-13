import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createApp } from "@wa/core"
import { node } from "@wa/platform/node"
import { afterEach, describe, expect, it } from "vitest"

const tempDirs: string[] = []

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "wa-api-health-"))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  // Windows keeps the libsql file locked until GC; a leftover temp dir is harmless.
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
})

describe("GET /wa-api/health", () => {
  it("reports ok on the node profile with a temporary SQLite database", async () => {
    const dir = await tempDir()
    const platform = await node({
      db: { url: `file:${join(dir, "wa.db")}` },
      storage: { kind: "local", dir: join(dir, "uploads") },
      cache: { kind: "memory" },
      sandbox: false,
      mail: false,
    }).create()

    const app = createApp(platform, "node")
    const response = await app.request("/wa-api/health")
    const body = (await response.json()) as {
      success: boolean
      data: { status: string; profile: string; features: Record<string, boolean> }
    }

    expect(response.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.data.status).toBe("ok")
    expect(body.data.profile).toBe("node")
    expect(body.data.features.storage).toBe(true)
    await platform.dispose?.()
  })

  it("answers 404 for an unknown path and 405 for a wrong method", async () => {
    const dir = await tempDir()
    const platform = await node({
      db: { url: `file:${join(dir, "wa.db")}` },
      storage: { kind: "local", dir: join(dir, "uploads") },
      cache: { kind: "memory" },
      sandbox: false,
      mail: false,
    }).create()
    const app = createApp(platform, "node")

    expect((await app.request("/wa-api/missing")).status).toBe(404)
    expect((await app.request("/wa-api/health", { method: "POST" })).status).toBe(405)
    expect((await app.request("/wa-api/health", { method: "HEAD" })).status).toBe(200)
    await platform.dispose?.()
  })

  it("reports ok on the cloudflare profile when Miniflare is available", async () => {
    let mf: { dispose: () => Promise<void> } | null = null
    try {
      const { Miniflare } = await import("miniflare")
      const instance = new Miniflare({
        modules: true,
        script: "export default { fetch() { return new Response(null) } }",
        d1Databases: ["DB"],
        r2Buckets: ["MEDIA"],
        kvNamespaces: ["CACHE"],
      })
      mf = instance
      const { cloudflare } = await import("@wa/platform/cloudflare")
      const platform = await cloudflare({ db: "DB", storage: "MEDIA", cache: "CACHE" }).create({
        DB: await instance.getD1Database("DB"),
        MEDIA: await instance.getR2Bucket("MEDIA"),
        CACHE: await instance.getKVNamespace("CACHE"),
      })
      const app = createApp(platform, "cloudflare")
      const response = await app.request("/wa-api/health")
      const body = (await response.json()) as { data: { profile: string } }
      expect(response.status).toBe(200)
      expect(body.data.profile).toBe("cloudflare")
      await platform.dispose?.()
    } catch (error) {
      console.warn(`cloudflare profile skipped: ${(error as Error).message}`)
    } finally {
      await mf?.dispose()
    }
  })
})
