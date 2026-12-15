import { afterEach, expect, it, vi } from "vitest"
import {
  call,
  describeEachTarget,
  json,
  openAuthApp,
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
    expect(listedFull?.map((tool) => tool.name)).toContain("content.create")

    const listedContent = (
      await json<JsonRpcResponse>(
        await rpc(app, contentOnly, { jsonrpc: "2.0", id: 3, method: "tools/list" }),
      )
    ).result?.tools
    expect(listedContent?.map((tool) => tool.name)).toContain("content.list")
    expect(listedContent?.map((tool) => tool.name)).not.toContain("site.getInfo")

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
    expect(resources?.map((resource) => resource.uri)).toEqual(["wa://schema", "wa://site"])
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

    const activity = await db.all("SELECT tool, status FROM mcp_activity ORDER BY at")
    expect(activity.map((row) => [row.tool, row.status])).toEqual([
      ["content.create", "ok"],
      ["site.getInfo", "error"],
    ])
  })
})
