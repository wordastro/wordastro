import { afterEach, expect, it, vi } from "vitest"
import {
  call,
  describeEachTarget,
  insertRows,
  json,
  openAuthApp,
  openRegistration,
  signUp,
  type TestApp,
  type TestDb,
} from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
}

interface JsonRpcResponse {
  jsonrpc: "2.0"
  id: number | string | null
  result?: {
    tools?: { name: string; inputSchema: { type?: string } }[]
    content?: { type: string; text: string }[]
    isError?: boolean
    protocolVersion?: string
    resources?: { uri: string }[]
    contents?: { uri: string; text: string }[]
    prompts?: { name: string }[]
    messages?: { content: { text: string } }[]
  }
  error?: { code: number; message: string }
}

async function createToken(app: TestApp, cookie: string, scopes: string[]): Promise<string> {
  const response = await call(app, "/wa-api/api-tokens", {
    body: { name: "MCP", scopes },
    cookie,
  })
  expect(response.status).toBe(201)
  return (await json<Envelope<{ token: string }>>(response)).data.token
}

const rpc = (app: TestApp, token: string, body: Record<string, unknown>) =>
  call(app, "/wa-api/mcp", {
    headers: { authorization: `Bearer ${token}` },
    body,
  })

vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("MCP server API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("speaks initialize, tools/list and tools/call with scope filtering and activity log", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const full = await createToken(app, admin, ["full"])
    const contentOnly = await createToken(app, admin, ["content"])
    const collection = await call(app, "/wa-api/collections", {
      cookie: admin,
      body: { slug: "posts", label: "Posts", labelSingular: "Post" },
    })
    expect(collection.status).toBe(201)

    const init = await rpc(app, full, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26" },
    })
    expect(init.status).toBe(200)
    const initialized = (await json<JsonRpcResponse>(init)).result
    expect(initialized?.protocolVersion).toBe("2025-03-26")

    const notified = await rpc(app, full, { jsonrpc: "2.0", method: "notifications/initialized" })
    expect(notified.status).toBe(202)

    const listedFull = (
      await json<JsonRpcResponse>(
        await rpc(app, full, { jsonrpc: "2.0", id: 2, method: "tools/list" }),
      )
    ).result?.tools
    expect(listedFull?.map((tool) => tool.name)).toContain("site.getInfo")
    expect(listedFull?.map((tool) => tool.name)).toContain("media.list")
    expect(listedFull?.map((tool) => tool.name)).toContain("media.generate")
    expect(listedFull?.map((tool) => tool.name)).toContain("media.uploadFromUrl")
    expect(listedFull?.map((tool) => tool.name)).toContain("media.edit")
    expect(listedFull?.map((tool) => tool.name)).toContain("menus.set")
    expect(listedFull?.map((tool) => tool.name)).toContain("content.create")
    expect(listedFull?.map((tool) => tool.name)).toContain("seo.get")
    expect(listedFull?.map((tool) => tool.name)).toContain("seo.update")
    expect(listedFull?.map((tool) => tool.name)).toContain("seo.createRedirect")
    expect(listedFull?.map((tool) => tool.name)).toContain("seo.analyze")

    const listedContent = (
      await json<JsonRpcResponse>(
        await rpc(app, contentOnly, { jsonrpc: "2.0", id: 3, method: "tools/list" }),
      )
    ).result?.tools
    expect(listedContent?.map((tool) => tool.name)).toContain("content.list")
    expect(listedContent?.map((tool) => tool.name)).not.toContain("site.getInfo")
    expect(listedContent?.map((tool) => tool.name)).toContain("seo.get")
    expect(listedContent?.map((tool) => tool.name)).not.toContain("seo.createRedirect")

    const createdResponse = await rpc(app, contentOnly, {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "content.create",
        arguments: {
          collection: "posts",
          title: "From MCP",
          contentFormat: "markdown",
          content: "# Hello",
        },
      },
    })
    const created = (await json<JsonRpcResponse>(createdResponse)).result
    expect(created?.isError).toBeUndefined()
    const createdEntry = JSON.parse(created?.content?.[0]?.text ?? "{}") as { id: string }
    expect(createdEntry.id).toBeTruthy()

    const forbidden = await rpc(app, contentOnly, {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "site.getInfo", arguments: {} },
    })
    const forbiddenResult = (await json<JsonRpcResponse>(forbidden)).result
    expect(forbiddenResult?.isError).toBe(true)

    const unknown = await rpc(app, full, {
      jsonrpc: "2.0",
      id: 6,
      method: "unknown/method",
    })
    expect((await json<JsonRpcResponse>(unknown)).error?.code).toBe(-32601)

    const resources = (
      await json<JsonRpcResponse>(
        await rpc(app, full, { jsonrpc: "2.0", id: 7, method: "resources/list" }),
      )
    ).result?.resources
    expect(resources?.map((resource) => resource.uri)).toEqual([
      "wa://schema",
      "wa://site",
      "wa://blocks",
    ])
    const schemaResource = (
      await json<JsonRpcResponse>(
        await rpc(app, full, {
          jsonrpc: "2.0",
          id: 8,
          method: "resources/read",
          params: { uri: "wa://schema" },
        }),
      )
    ).result?.contents?.[0]
    expect(schemaResource).toMatchObject({ uri: "wa://schema" })
    expect(schemaResource?.text).toContain('"slug":"posts"')
    const blocksResource = (
      await json<JsonRpcResponse>(
        await rpc(app, full, {
          jsonrpc: "2.0",
          id: 81,
          method: "resources/read",
          params: { uri: "wa://blocks" },
        }),
      )
    ).result?.contents?.[0]
    expect(blocksResource?.text).toContain('"name":"core/heading"')

    const prompts = (
      await json<JsonRpcResponse>(
        await rpc(app, full, { jsonrpc: "2.0", id: 9, method: "prompts/list" }),
      )
    ).result?.prompts
    expect(prompts?.map((prompt) => prompt.name)).toContain("build-site")
    const prompt = (
      await json<JsonRpcResponse>(
        await rpc(app, full, {
          jsonrpc: "2.0",
          id: 10,
          method: "prompts/get",
          params: { name: "build-site", arguments: { brief: "A bakery" } },
        }),
      )
    ).result?.messages?.[0]
    expect(prompt?.content.text).toContain("A bakery")
    const promptNames = (
      await json<JsonRpcResponse>(
        await rpc(app, full, { jsonrpc: "2.0", id: 11, method: "prompts/list" }),
      )
    ).result?.prompts?.map((prompt) => prompt.name)
    expect(promptNames).toEqual(
      expect.arrayContaining(["build-site", "write-post", "seo-audit", "translate-page"]),
    )

    const updated = await rpc(app, contentOnly, {
      jsonrpc: "2.0",
      id: 12,
      method: "tools/call",
      params: { name: "site.updateSettings", arguments: { blogname: "Not allowed" } },
    })
    expect((await json<JsonRpcResponse>(updated)).result?.isError).toBe(true)
    const settingsUpdate = await rpc(app, full, {
      jsonrpc: "2.0",
      id: 13,
      method: "tools/call",
      params: { name: "site.updateSettings", arguments: { blogname: "Updated site" } },
    })
    const settingsResult = JSON.parse(
      (await json<JsonRpcResponse>(settingsUpdate)).result?.content?.[0]?.text ?? "{}",
    ) as Record<string, unknown>
    expect(settingsResult["site:blogname"]).toBe("Updated site")
    const info = await rpc(app, full, {
      jsonrpc: "2.0",
      id: 14,
      method: "tools/call",
      params: { name: "site.getInfo", arguments: {} },
    })
    expect(
      JSON.parse((await json<JsonRpcResponse>(info)).result?.content?.[0]?.text ?? "{}"),
    ).toMatchObject({ "site:blogname": "Updated site" })

    const activity = await db.all("SELECT tool, status FROM mcp_activity ORDER BY at")
    expect(activity.map((row) => [row.tool, row.status])).toEqual([
      ["content.create", "ok"],
      ["site.getInfo", "error"],
      ["site.updateSettings", "error"],
      ["site.updateSettings", "ok"],
      ["site.getInfo", "ok"],
    ])
  })

  it("limits write tool calls per token", async () => {
    db = await openDb()
    const fixedNow = Date.parse("2026-01-01T00:00:00Z")
    const { app } = await openAuthApp(db, { now: () => fixedNow })
    const admin = await signUp(app, "admin@example.com")
    const token = await createToken(app, admin, ["full"])
    for (let index = 0; index < 20; index += 1) {
      const response = await rpc(app, token, {
        jsonrpc: "2.0",
        id: index,
        method: "tools/call",
        params: {
          name: "site.updateSettings",
          arguments: { blogname: `Site ${index}` },
        },
      })
      expect(response.status).toBe(200)
      expect((await json<JsonRpcResponse>(response)).result?.isError).toBeUndefined()
    }
    const blocked = await rpc(app, token, {
      jsonrpc: "2.0",
      id: 99,
      method: "tools/call",
      params: { name: "site.updateSettings", arguments: { blogname: "Too many" } },
    })
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get("retry-after")).toBeTruthy()
    expect(blocked.headers.get("ratelimit-limit")).toBe("20")
    expect((await json<JsonRpcResponse>(blocked)).error?.code).toBe(-32029)

    const readTool = await rpc(app, token, {
      jsonrpc: "2.0",
      id: 100,
      method: "tools/call",
      params: { name: "site.getInfo", arguments: {} },
    })
    expect(readTool.status).toBe(200)
    expect(readTool.headers.get("ratelimit-limit")).toBe("60")
  })

  it("creates and reads custom field groups through MCP tools", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const full = await createToken(app, admin, ["full"])
    const collection = await call(app, "/wa-api/collections", {
      cookie: admin,
      body: { slug: "listings", label: "Listings", labelSingular: "Listing" },
    })
    expect(collection.status).toBe(201)

    const saved = await rpc(app, full, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "fields.saveGroup",
        arguments: {
          title: "Listing details",
          location: [[{ param: "postType", operator: "==", value: "listings" }]],
          fields: [{ name: "price", label: "Price", type: "number" }],
        },
      },
    })
    const savedResult = JSON.parse(
      (await json<JsonRpcResponse>(saved)).result?.content?.[0]?.text ?? "{}",
    ) as { key: string; fields: { name: string }[] }
    expect(savedResult.key).toMatch(/^group_/)
    expect(savedResult.fields[0]?.name).toBe("price")

    const listed = await rpc(app, full, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "fields.listGroups", arguments: {} },
    })
    const groups = JSON.parse(
      (await json<JsonRpcResponse>(listed)).result?.content?.[0]?.text ?? "{}",
    ) as { items: { key: string }[] }
    expect(groups.items.map((item) => item.key)).toContain(savedResult.key)

    const schema = await rpc(app, full, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "schema.getCollection", arguments: { slug: "listings" } },
    })
    const collectionResult = JSON.parse(
      (await json<JsonRpcResponse>(schema)).result?.content?.[0]?.text ?? "{}",
    ) as { fields: { slug: string; type: string }[] }
    expect(collectionResult.fields).toEqual([
      expect.objectContaining({ slug: "price", type: "number" }),
    ])
  })

  it("sets and reads a location menu through MCP tools", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const full = await createToken(app, admin, ["full"])
    const saved = await rpc(app, full, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "menus.set",
        arguments: {
          location: "primary",
          items: [
            { label: "Home", url: "/" },
            { label: "About", url: "/about/" },
          ],
        },
      },
    })
    const menu = JSON.parse(
      (await json<JsonRpcResponse>(saved)).result?.content?.[0]?.text ?? "{}",
    ) as { id: string; label: string; items: { label: string }[] }
    expect(menu.label).toBe("Primary")
    expect(menu.items.map((item) => item.label)).toEqual(["Home", "About"])

    const replaced = await rpc(app, full, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "menus.set",
        arguments: {
          location: "primary",
          label: "Top menu",
          replace: true,
          items: [{ label: "Contact", url: "/contact/" }],
        },
      },
    })
    const next = JSON.parse(
      (await json<JsonRpcResponse>(replaced)).result?.content?.[0]?.text ?? "{}",
    ) as { id: string; label: string; items: { label: string }[] }
    expect(next.id).toBe(menu.id)
    expect(next.label).toBe("Top menu")
    expect(next.items.map((item) => item.label)).toEqual(["Contact"])

    const read = await rpc(app, full, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "menus.get", arguments: { location: "primary" } },
    })
    const loaded = JSON.parse(
      (await json<JsonRpcResponse>(read)).result?.content?.[0]?.text ?? "{}",
    ) as { id: string; items: { label: string }[] }
    expect(loaded.id).toBe(menu.id)
    expect(loaded.items.map((item) => item.label)).toEqual(["Contact"])
    expect((await db.all("SELECT id FROM menus")).length).toBe(1)
  })

  it("lists media through MCP tools", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const full = await createToken(app, admin, ["full"])
    const listedMedia = await rpc(app, full, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "media.list", arguments: { page: 1, perPage: 10 } },
    })
    const page = JSON.parse(
      (await json<JsonRpcResponse>(listedMedia)).result?.content?.[0]?.text ?? "{}",
    ) as { items: unknown[]; page: number; pages: number; total: number }
    expect(page).toMatchObject({ items: [], page: 1, pages: 1, total: 0 })
    const missing = await rpc(app, full, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "media.get", arguments: { id: "missing" } },
    })
    expect((await json<JsonRpcResponse>(missing)).result?.isError).toBe(true)
  })

  it("serves the site builder skill zip to AI users", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    await openRegistration(db, "subscriber")
    const subscriber = await signUp(app, "reader@example.com")
    expect((await call(app, "/wa-api/mcp/skill", { cookie: subscriber })).status).toBe(403)
    const response = await call(app, "/wa-api/mcp/skill", { cookie: admin })
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("application/zip")
    expect(response.headers.get("content-disposition")).toContain("wordastro-mcp-skill.zip")
    const bytes = new Uint8Array(await response.arrayBuffer())
    expect(bytes[0]).toBe(0x50)
    expect(bytes[1]).toBe(0x4b)
    const text = new TextDecoder().decode(bytes)
    expect(text).toContain("SKILL.md")
    expect(text).toContain("mcp.json")
    expect(text).toContain("/wa-api/mcp")
    expect(text).toContain("core/group")
    expect(text).toContain("site.build")
  })

  it("edits blocks through content.blocks tools", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const full = await createToken(app, admin, ["full"])
    expect(
      (
        await call(app, "/wa-api/collections", {
          cookie: admin,
          body: { slug: "posts", label: "Posts", labelSingular: "Post" },
        })
      ).status,
    ).toBe(201)
    const created = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: {
        collection: "posts",
        title: "Block entry",
        slug: "block-entry",
        status: "draft",
        contentFormat: "blocks",
        content: [
          {
            _type: "core/paragraph",
            _key: "p1",
            _version: 1,
            attrs: { text: { spans: [{ text: "First" }] } },
          },
        ],
      },
    })
    expect(created.status, await created.clone().text()).toBe(201)
    const entryId = ((await created.json()) as Envelope<{ id: string }>).data.id
    const tool = async (name: string, args: Record<string, unknown>) => {
      const response = await rpc(app, full, {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      })
      const body = await json<JsonRpcResponse>(response)
      return {
        isError: body.result?.isError,
        value: JSON.parse(body.result?.content?.[0]?.text ?? "{}") as {
          content?: { _key: string; attrs: Record<string, unknown> }[]
          error?: { code: string }
        },
      }
    }
    const inserted = await tool("content.blocks.insert", {
      id: entryId,
      block: {
        _type: "core/heading",
        _version: 1,
        attrs: { level: 2, text: { spans: [{ text: "Second" }] } },
      },
    })
    expect(inserted.isError).toBeUndefined()
    expect(inserted.value.content).toHaveLength(2)
    const headingKey = inserted.value.content?.[1]?._key ?? ""
    expect(headingKey).toMatch(/^[A-Za-z0-9_-]+$/)

    const updated = await tool("content.blocks.update", {
      id: entryId,
      key: headingKey,
      attrs: { level: 3, text: { spans: [{ text: "Changed" }] } },
    })
    expect(updated.value.content?.[1]?.attrs).toMatchObject({
      level: 3,
      text: { spans: [{ text: "Changed" }] },
    })
    const moved = await tool("content.blocks.move", {
      id: entryId,
      key: headingKey,
      targetKey: "p1",
      position: "before",
    })
    expect(moved.value.content?.map((node) => node._key)).toEqual([headingKey, "p1"])
    const removed = await tool("content.blocks.remove", { id: entryId, key: "p1" })
    expect(removed.value.content?.map((node) => node._key)).toEqual([headingKey])

    const markdown = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: {
        collection: "posts",
        title: "Markdown entry",
        slug: "markdown-entry",
        contentFormat: "markdown",
        content: "# Hi",
      },
    })
    const markdownId = ((await markdown.json()) as Envelope<{ id: string }>).data.id
    const rejected = await tool("content.blocks.remove", { id: markdownId, key: "p1" })
    expect(rejected.isError).toBe(true)
    expect(rejected.value.error?.code).toBe("VALIDATION_ERROR")
  })

  it("creates terms and assigns them through MCP tools", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const full = await createToken(app, admin, ["full"])
    expect(
      (
        await call(app, "/wa-api/collections", {
          cookie: admin,
          body: { slug: "posts", label: "Posts", labelSingular: "Post" },
        })
      ).status,
    ).toBe(201)
    const now = new Date().toISOString()
    await insertRows(db, "taxonomies", [
      {
        name: "category",
        label: "Categories",
        label_singular: "Category",
        collections: JSON.stringify(["posts"]),
        translation_group: "category",
        source: "core",
        created_at: now,
        updated_at: now,
      },
    ])
    const entry = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: {
        collection: "posts",
        title: "Term entry",
        slug: "term-entry",
        contentFormat: "markdown",
        content: "Body",
      },
    })
    expect(entry.status, await entry.clone().text()).toBe(201)
    const entryId = ((await entry.json()) as Envelope<{ id: string }>).data.id
    const tool = async (name: string, args: Record<string, unknown>) => {
      const response = await rpc(app, full, {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      })
      const body = await json<JsonRpcResponse>(response)
      return {
        isError: body.result?.isError,
        value: JSON.parse(body.result?.content?.[0]?.text ?? "{}"),
      }
    }
    const created = await tool("terms.create", {
      taxonomy: "category",
      slug: "news",
      label: "News",
    })
    expect(created.isError).toBeUndefined()
    const termId = (created.value as { id: string }).id
    expect(termId).toBeTruthy()
    const assigned = await tool("terms.assign", {
      entryId,
      taxonomy: "category",
      termIds: [termId],
    })
    expect(assigned.isError).toBeUndefined()
    expect((assigned.value as { id: string }[]).map((term) => term.id)).toEqual([termId])
    const listed = await tool("taxonomies.listTerms", { taxonomy: "category" })
    expect((listed.value as { slug: string }[]).map((term) => term.slug)).toEqual(["news"])
    const linked = await db.all("SELECT term_group FROM entry_terms WHERE taxonomy = 'category'")
    expect(linked).toHaveLength(1)
  })

  it("creates and duplicates section patterns through MCP tools", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const full = await createToken(app, admin, ["full"])
    expect(
      (
        await call(app, "/wa-api/collections", {
          cookie: admin,
          body: { slug: "posts", label: "Posts", labelSingular: "Post" },
        })
      ).status,
    ).toBe(201)
    const entryResponse = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: { collection: "posts", title: "MCP SEO" },
    })
    expect(entryResponse.status).toBe(201)
    const createdEntry = (await json<Envelope<{ id: string }>>(entryResponse)).data
    const callTool = async (name: string, args: Record<string, unknown>) => {
      const response = await rpc(app, full, {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      })
      const body = await json<JsonRpcResponse>(response)
      return {
        isError: body.result?.isError,
        value: JSON.parse(body.result?.content?.[0]?.text ?? "{}"),
      }
    }
    const paragraph = {
      _type: "core/paragraph",
      _key: "p1",
      _version: 1,
      attrs: { text: { spans: [{ text: "Pattern block" }] } },
    }
    const created = await callTool("patterns.create", {
      title: "Hero section",
      synced: true,
      content: [paragraph],
    })
    expect(created.isError).toBeUndefined()
    const pattern = created.value as { id: string; slug: string; title: string }
    expect(pattern).toMatchObject({ slug: "hero-section", title: "Hero section" })
    const duplicated = await callTool("patterns.duplicate", { id: pattern.id })
    expect(duplicated.isError).toBeUndefined()
    expect((duplicated.value as { title: string; content: unknown[] }).title).toBe(
      "Hero section copy",
    )
    expect((duplicated.value as { content: unknown[] }).content).toHaveLength(1)
    const listed = await callTool("patterns.list", {})
    expect((listed.value as { title: string }[]).map((item) => item.title)).toEqual([
      "Hero section",
      "Hero section copy",
    ])

    const savedSeo = await callTool("seo.update", {
      id: createdEntry.id,
      seo: { title: "%title% | MCP", description: "From the assistant", noindex: true },
    })
    expect(savedSeo.isError).toBeUndefined()
    const readSeo = await callTool("seo.get", { id: createdEntry.id })
    expect(readSeo.value).toMatchObject({ title: "%title% | MCP", noindex: true })
    const analysis = await callTool("seo.analyze", { id: createdEntry.id })
    expect(analysis.value).toMatchObject({ score: null })
    const redirect = await callTool("seo.createRedirect", {
      source: "/mcp-old/",
      target: "/hello-world/",
    })
    expect(redirect.isError).toBeUndefined()
    expect((redirect.value as { source: string; hits: number }).source).toBe("/mcp-old/")
    const redirects = await callTool("seo.listRedirects", {})
    expect((redirects.value as { source: string }[]).map((rule) => rule.source)).toContain(
      "/mcp-old/",
    )
    const misses = await callTool("seo.list404", {})
    expect(Array.isArray(misses.value)).toBe(true)
  })
})
