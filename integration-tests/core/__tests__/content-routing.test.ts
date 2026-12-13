import { resolveUrl } from "@wa/content"
import { createCollection, createEntry, publishEntry, setOptions, updateEntry } from "@wa/core"
import { entries, redirects } from "@wa/db"
import { eq } from "drizzle-orm"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb } from "../../helpers"
import { contentSetup } from "../../helpers/content"

const at = (path: string) => resolveUrl(new URL(path, "http://site.test"))

async function seededPost(db: TestDb) {
  const setup = await contentSetup(db)
  const [post] = await setup.platform.db.client
    .select()
    .from(entries)
    .where(eq(entries.slug, "hello-world"))
  if (!post) throw new Error("the example seed has no hello-world post")
  return { ...setup, post }
}

await describeEachTarget("content routing and permalinks", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("resolves the seeded post with the default post name structure", async () => {
    db = await open()
    const { post } = await seededPost(db)
    const resolved = await at("/hello-world/")
    expect(resolved).toMatchObject({ kind: "entry", canonical: "/hello-world/", isPreview: false })
    if (resolved.kind !== "entry") throw new Error("expected an entry")
    expect(resolved.entry.data).toMatchObject({ id: post.id, title: "Hello world" })
    expect(resolved.entry.cacheHint.tags).toEqual([`wa:entry:${post.id}`, "wa:collection:posts"])
    expect((await at("/hello-world")).kind).toBe("entry")
    expect(await at("/")).toEqual({ kind: "home" })
    expect(await at("/missing/")).toEqual({ kind: "404" })
  })

  it("moves plain links to the pretty permalink", async () => {
    db = await open()
    const { post } = await seededPost(db)
    expect(await at(`/?p=${post.id}`)).toEqual({
      kind: "redirect",
      location: "/hello-world/",
      status: 301,
    })
  })

  it("follows the permalink structure option and checks date tokens", async () => {
    db = await open()
    const { admin } = await seededPost(db)
    await setOptions(admin, { "site:permalink_structure": "/%year%/%monthnum%/%postname%/" })
    expect((await at("/2026/01/hello-world/")).kind).toBe("entry")
    expect((await at("/2025/01/hello-world/")).kind).toBe("404")
    expect((await at("/hello-world/")).kind).toBe("404")
  })

  it("routes a collection by its url pattern", async () => {
    db = await open()
    const { admin } = await seededPost(db)
    await createCollection(admin, {
      slug: "products",
      label: "Products",
      labelSingular: "Product",
      urlPattern: "/shop/{slug}",
    })
    const product = await createEntry(admin, { collection: "products", title: "Red shoe" })
    await publishEntry(admin, product.id)
    const resolved = await at("/shop/red-shoe/")
    expect(resolved).toMatchObject({ kind: "entry", canonical: "/shop/red-shoe/" })
  })

  it("answers table redirects and old slugs of live entries", async () => {
    db = await open()
    const { admin, platform, post } = await seededPost(db)
    await platform.db.client.insert(redirects).values({
      id: "r1",
      source: "/old-page",
      target: "/hello-world/",
      code: 302,
      createdAt: "2026-01-01",
      updatedAt: "2026-01-01",
    })
    expect(await at("/old-page")).toEqual({
      kind: "redirect",
      location: "/hello-world/",
      status: 302,
    })
    await updateEntry(admin, post.id, { slug: "hello-again" })
    await updateEntry(admin, post.id, { slug: "hello-third" })
    const moved = { kind: "redirect", location: "/hello-third/", status: 301 }
    expect(await at("/hello-world/")).toEqual(moved)
    expect(await at("/hello-again/")).toEqual(moved)
  })

  it("hides drafts from public paths", async () => {
    db = await open()
    const { admin } = await seededPost(db)
    await createEntry(admin, { collection: "posts", title: "Secret", slug: "secret" })
    expect(await at("/secret/")).toEqual({ kind: "404" })
  })
})
