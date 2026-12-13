import { getWaEntry, resolveUrl, withPageCache } from "@wa/content"
import {
  createEntry,
  createPreviewUrl,
  signPreviewToken,
  updateEntry,
  verifyPreviewToken,
} from "@wa/core"
import { entries } from "@wa/db"
import type { Cache } from "@wa/platform"
import { eq } from "drizzle-orm"
import { afterEach, expect, it } from "vitest"
import { createCloudflareCache } from "../../../packages/platform/src/cloudflare/cache.ts"
import { createMemoryCache } from "../../../packages/platform/src/node/cache-memory.ts"
import { describeEachTarget, type TargetName, type TestDb } from "../../helpers"
import { contentSetup } from "../../helpers/content"

const SITE = "http://site.test"

/** The node profile caches in memory, the cloudflare profile in KV (Miniflare here). */
async function targetCache(target: TargetName): Promise<{ cache: Cache; close(): Promise<void> }> {
  if (target === "sqlite") return { cache: createMemoryCache(), close: async () => {} }
  const { Miniflare } = await import(/* @vite-ignore */ "miniflare" as string)
  const mf = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response(null) } }",
    kvNamespaces: ["CACHE"],
  })
  return {
    cache: createCloudflareCache({ kv: await mf.getKVNamespace("CACHE") }),
    close: () => mf.dispose(),
  }
}

await describeEachTarget("preview tokens and the page cache", (open, target) => {
  let db: TestDb
  let closeCache: (() => Promise<void>) | undefined
  afterEach(async () => {
    await closeCache?.()
    await db?.close()
  })

  it("shows a draft only with a valid token for that entry", async () => {
    db = await open()
    const { admin, platform } = await contentSetup(db)
    const draft = await createEntry(admin, { collection: "posts", title: "Draft", slug: "draft" })
    const { url, token } = await createPreviewUrl(admin, "posts", draft.id, { expiresIn: "10m" })
    const previewed = await resolveUrl(new URL(url, SITE))
    expect(previewed).toMatchObject({ kind: "entry", isPreview: true })
    expect((await resolveUrl(new URL(`/draft/?_preview=${token}`, SITE))).kind).toBe("entry")
    expect((await getWaEntry("posts", "draft", { preview: token })).isPreview).toBe(true)
    expect((await resolveUrl(new URL("/draft/", SITE))).kind).toBe("404")

    const other = await createEntry(admin, { collection: "posts", title: "Other", slug: "other" })
    expect((await getWaEntry("posts", other.id, { preview: token })).entry).toBeUndefined()
    expect(await verifyPreviewToken(platform, token)).toMatchObject({ cid: `posts:${draft.id}` })
  })

  it("rejects expired and tampered tokens", async () => {
    db = await open()
    const { admin, platform } = await contentSetup(db)
    const draft = await createEntry(admin, { collection: "posts", title: "Draft", slug: "draft" })
    const cid = `posts:${draft.id}`
    const expired = await signPreviewToken(platform, cid, 60, Date.now() - 120_000)
    expect(await verifyPreviewToken(platform, expired)).toBeNull()
    expect((await getWaEntry("posts", "draft", { preview: expired })).entry).toBeUndefined()

    const valid = await signPreviewToken(platform, cid, 3600)
    const [body = "", signature = ""] = valid.split(".")
    const forged = btoa(JSON.stringify({ cid, iat: 0, exp: 9_999_999_999 })).replace(/=+$/, "")
    const flipped = `${signature.slice(0, -2)}${signature.endsWith("AA") ? "BB" : "AA"}`
    expect(await verifyPreviewToken(platform, `${forged}.${signature}`)).toBeNull()
    expect(await verifyPreviewToken(platform, `${body}.${flipped}`)).toBeNull()
    expect(await verifyPreviewToken(platform, "not-a-token")).toBeNull()
  })

  it("serves the cached page until a service update purges its tags", async () => {
    db = await open()
    const opened = await targetCache(target)
    closeCache = opened.close
    const { admin } = await contentSetup(db, opened.cache)
    const request = new Request(`${SITE}/hello-world/`)
    let tags: string[] | undefined
    const render = async () => {
      const resolved = await resolveUrl(new URL(request.url))
      if (resolved.kind !== "entry") return new Response("missing", { status: 404 })
      tags = resolved.entry.cacheHint.tags
      return new Response(String(resolved.entry.data.title), { status: 200 })
    }
    const serve = () => withPageCache({ cache: opened.cache, request, render, tags: () => tags })

    const first = await serve()
    expect(first.headers.get("x-wa-cache")).toBe("miss")
    expect(await first.text()).toBe("Hello world")
    const [post] = await admin.platform.db.client
      .select()
      .from(entries)
      .where(eq(entries.slug, "hello-world"))
    // A write behind the service layer's back is not seen: the page comes from the cache.
    await admin.platform.db.client
      .update(entries)
      .set({ title: "Sneaky" })
      .where(eq(entries.id, post?.id ?? ""))
    const cached = await serve()
    expect(cached.headers.get("x-wa-cache")).toBe("hit")
    expect(await cached.text()).toBe("Hello world")

    await updateEntry(admin, post?.id ?? "", { title: "Fresh title" })
    const fresh = await serve()
    expect(fresh.headers.get("x-wa-cache")).toBe("miss")
    expect(await fresh.text()).toBe("Fresh title")
  })

  it("bypasses the cache for previews and signed-in visitors", async () => {
    db = await open()
    const opened = await targetCache(target)
    closeCache = opened.close
    await contentSetup(db, opened.cache)
    const render = async () => new Response("page")
    for (const request of [
      new Request(`${SITE}/hello-world/?_preview=abc`),
      new Request(`${SITE}/hello-world/`, { headers: { cookie: "wa.session=x" } }),
    ]) {
      const response = await withPageCache({
        cache: opened.cache,
        request,
        render,
        tags: () => ["t"],
      })
      expect(response.headers.get("x-wa-cache")).toBeNull()
    }
  })
})
