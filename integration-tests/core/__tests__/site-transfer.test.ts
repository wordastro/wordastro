import {
  exportSite,
  HookEngine,
  IMPORT_MAX_BYTES,
  planImport,
  providerRegistryFor,
  ROLE_CAPABILITIES,
  runImport,
  type ServiceContext,
} from "@wa/core"
import { ensureCoreContent, entries, migrate, seed } from "@wa/db"
import { asc } from "drizzle-orm"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb, testPlatform } from "../../helpers"

function ctxFor(db: TestDb, role: "administrator" | "editor"): ServiceContext {
  const { platform } = testPlatform(db)
  const capabilities = new Set(ROLE_CAPABILITIES[role])
  return {
    platform,
    hooks: new HookEngine(),
    providers: providerRegistryFor(platform).bind(platform).providers,
    user: { id: `${role}-1`, role, capabilities },
  }
}

async function prepare(db: TestDb): Promise<void> {
  await migrate(db.database)
  await ensureCoreContent(db.database)
}

const SITE = {
  collections: [{ slug: "books", label: "Books", labelSingular: "Book" }],
  fields: [
    {
      collectionSlug: "books",
      slug: "rating",
      label: "Rating",
      type: "number",
      required: true,
      sortOrder: 1,
    },
  ],
  terms: [{ taxonomy: "category", slug: "news", label: "News" }],
  fieldGroups: [
    {
      key: "group_transfer",
      title: "Transfer fields",
      active: true,
      location: [[{ param: "postType", operator: "==", value: "books" }]],
      fields: [{ name: "trivia", label: "Trivia", type: "text" }],
    },
  ],
  patterns: [
    {
      slug: "transfer-pattern",
      title: "Transfer pattern",
      content: [
        {
          _type: "core/paragraph",
          _key: "p1",
          _version: 1,
          attrs: { text: { spans: [{ text: "Pattern body" }] } },
        },
      ],
    },
  ],
  templates: [
    {
      theme: "twentyfive",
      slug: "front-page",
      title: "Front page",
      content: [
        {
          _type: "core/heading",
          _key: "h1",
          _version: 1,
          attrs: { level: 1, text: { spans: [{ text: "Transfer home" }] } },
        },
      ],
    },
  ],
  templateParts: [
    {
      theme: "twentyfive",
      slug: "header",
      area: "header",
      title: "Header",
      content: [
        {
          _type: "core/paragraph",
          _key: "p1",
          _version: 1,
          attrs: { text: { spans: [{ text: "Transfer header" }] } },
        },
      ],
    },
  ],
  menus: [
    {
      name: "transfer-menu",
      label: "Transfer menu",
      locations: ["footer"],
      items: [
        { label: "Home", url: "/" },
        { label: "Books", url: "/books/", children: [{ label: "Dune", url: "/books/dune/" }] },
      ],
    },
  ],
  content: {
    posts: [
      {
        slug: "hello",
        title: "Hello",
        status: "published",
        contentMarkdown: "# Hi",
        publishedAt: "2026-01-02T00:00:00.000Z",
        terms: [{ taxonomy: "category", slug: "news" }],
      },
      { slug: "child", title: "Child", parentSlug: "hello", data: { a: 1 } },
    ],
    pages: [{ slug: "about", title: "About", status: "published", content: [{ type: "p" }] }],
    books: [
      {
        slug: "dune",
        title: "Dune",
        sticky: true,
        menuOrder: 3,
        content: [
          {
            _type: "core/paragraph",
            _key: "p1",
            _version: 1,
            attrs: { text: { spans: [{ text: "Spice", marks: ["strong"] }], markDefs: [] } },
          },
        ],
      },
    ],
  },
}

async function snapshot(db: TestDb) {
  const rows = await db.database.client
    .select()
    .from(entries)
    .orderBy(asc(entries.collection), asc(entries.slug))
  return rows.map((row) => ({
    collection: row.collection,
    slug: row.slug,
    title: row.title,
    status: row.status,
    content: row.content,
    contentFormat: row.contentFormat,
    data: row.data,
    sticky: row.sticky,
    menuOrder: row.menuOrder,
    publishedAt: row.publishedAt,
    hasParent: row.parentId !== null,
  }))
}

await describeEachTarget("site export and import", (open) => {
  const dbs: TestDb[] = []
  afterEach(async () => {
    for (const db of dbs.splice(0)) await db.close()
  })

  it("round-trips entries into a fresh database", async () => {
    const source = await open()
    dbs.push(source)
    await prepare(source)
    await seed(source.database, {
      ...SITE,
      options: {
        "site:seo_home_title": "Transfer home",
        "site:theme_tokens": { background: "#faf7f0" },
      },
    })
    const exported = await exportSite(ctxFor(source, "administrator"))
    // Blocks entries also carry a Markdown copy; import keeps their JSON (docs/07 §4.9).
    const dune = exported.content.books?.[0]
    expect(dune?.contentMarkdown).toBe("**Spice**\n")
    expect(Array.isArray(dune?.content)).toBe(true)
    const file = JSON.stringify(exported)

    const target = await open()
    dbs.push(target)
    await prepare(target)
    const ctx = ctxFor(target, "administrator")
    const plan = await planImport(ctx, file)
    expect(plan.counts.entries).toBe(4)
    expect(plan.counts.fields).toBe(1)
    expect(plan.counts.options).toBeGreaterThanOrEqual(2)
    expect(plan.counts.menus).toBeGreaterThanOrEqual(1)
    expect(plan.counts.fieldGroups).toBe(1)
    expect(plan.counts.patterns).toBe(1)
    expect(plan.counts.templates).toBe(1)
    expect(plan.counts.templateParts).toBe(1)
    expect(exported.fieldGroups?.[0]).toMatchObject({
      key: "group_transfer",
      title: "Transfer fields",
    })
    expect(exported.content.posts?.find((item) => item.slug === "hello")?.terms).toEqual([
      { taxonomy: "category", slug: "news", locale: "en" },
    ])
    expect(exported.patterns?.[0]).toMatchObject({
      slug: "transfer-pattern",
      title: "Transfer pattern",
    })
    expect(exported.menus?.find((menu) => menu.name === "transfer-menu")).toMatchObject({
      name: "transfer-menu",
      locations: ["footer"],
      items: [
        { label: "Home", url: "/" },
        {
          label: "Books",
          url: "/books/",
          children: [{ label: "Dune", url: "/books/dune/" }],
        },
      ],
    })
    expect(exported.options).toMatchObject({
      "site:seo_home_title": "Transfer home",
      "site:theme_tokens": { background: "#faf7f0" },
    })
    expect(exported.fields).toEqual([
      expect.objectContaining({ collectionSlug: "books", slug: "rating", type: "number" }),
    ])
    expect(plan.conflicts.map((item) => item.key)).toContain("posts")
    expect(plan.conflicts.some((item) => item.kind === "entry")).toBe(false)
    const result = await runImport(ctx, file)
    expect(result.imported.entries).toBe(4)
    expect(result.imported.fields).toBe(1)
    expect(result.imported.options).toBeGreaterThanOrEqual(2)
    expect(result.imported.menus).toBe(1)
    expect(result.imported.fieldGroups).toBe(1)
    expect(result.imported.patterns).toBe(1)
    expect(result.imported.templates).toBe(1)
    expect(result.imported.templateParts).toBe(1)
    expect(await snapshot(target)).toEqual(await snapshot(source))
    const importedFields = await target.all("SELECT slug, type FROM fields WHERE slug = 'rating'")
    expect(importedFields).toEqual([{ slug: "rating", type: "number" }])
    const importedMenus = await target.all(
      "SELECT mi.label, mi.url, mi.parent_id FROM menu_items mi JOIN menus m ON m.id = mi.menu_id WHERE m.name = 'transfer-menu'",
    )
    expect(importedMenus.map((row: { label: string }) => row.label).sort()).toEqual([
      "Books",
      "Dune",
      "Home",
    ])
    expect(
      importedMenus.find((row: { label: string }) => row.label === "Dune")?.parent_id,
    ).toBeTruthy()
    const importedFieldGroups = await target.all(
      "SELECT title FROM field_groups WHERE key = 'group_transfer'",
    )
    expect(importedFieldGroups).toEqual([{ title: "Transfer fields" }])
    const importedPatterns = await target.all(
      "SELECT title FROM patterns WHERE slug = 'transfer-pattern'",
    )
    expect(importedPatterns).toEqual([{ title: "Transfer pattern" }])
    const importedTerms = await target.all(
      "SELECT t.slug FROM entry_terms et JOIN terms t ON t.translation_group = et.term_group WHERE et.taxonomy = 'category'",
    )
    expect(importedTerms).toEqual([{ slug: "news" }])
    const importedTemplates = await target.all(
      "SELECT title FROM theme_templates WHERE theme = 'twentyfive' AND slug = 'front-page'",
    )
    expect(importedTemplates).toEqual([{ title: "Front page" }])
    const importedParts = await target.all(
      "SELECT title FROM theme_template_parts WHERE theme = 'twentyfive' AND slug = 'header'",
    )
    expect(importedParts).toEqual([{ title: "Header" }])
    const importedOptions = await target.all(
      "SELECT key FROM options WHERE key IN ('site:seo_home_title', 'site:theme_tokens') ORDER BY key",
    )
    expect(importedOptions).toEqual([{ key: "site:seo_home_title" }, { key: "site:theme_tokens" }])

    // A second run skips every existing slug instead of failing.
    const again = await runImport(ctx, file)
    expect(again.imported.entries).toBe(0)
    expect(
      (await planImport(ctx, file)).conflicts.filter((item) => item.kind === "entry"),
    ).toHaveLength(4)
  })

  it("filters the export by collection and status", async () => {
    const db = await open()
    dbs.push(db)
    await prepare(db)
    await seed(db.database, SITE)
    const ctx = ctxFor(db, "administrator")
    const posts = await exportSite(ctx, { content: "posts", status: "published" })
    expect(posts.collections.map((item) => item.slug)).toEqual(["posts"])
    expect(
      Object.values(posts.content)
        .flat()
        .map((item) => item.slug),
    ).toEqual(["hello"])
  })

  it("rejects invalid, oversize and unauthorized imports", async () => {
    const db = await open()
    dbs.push(db)
    await prepare(db)
    const ctx = ctxFor(db, "administrator")
    await expect(planImport(ctx, "{not json")).rejects.toMatchObject({ status: 422 })
    await expect(
      planImport(ctx, JSON.stringify({ collections: [{ slug: 1 }] })),
    ).rejects.toMatchObject({ status: 422 })
    await expect(planImport(ctx, " ".repeat(IMPORT_MAX_BYTES + 1))).rejects.toMatchObject({
      status: 413,
    })
    const editor = ctxFor(db, "editor")
    await expect(planImport(editor, "{}")).rejects.toMatchObject({ status: 403 })
    await expect(runImport(editor, "{}")).rejects.toMatchObject({ status: 403 })
    await expect(exportSite(editor)).rejects.toMatchObject({ status: 403 })
  })
})
