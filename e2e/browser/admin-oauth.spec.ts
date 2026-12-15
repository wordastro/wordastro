import { expect, test } from "./admin-session.ts"

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "")

async function pkce() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)))
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))
  return { verifier, challenge: base64url(new Uint8Array(digest)) }
}

function originOf(testInfo: { project: { use: { baseURL?: string } } }): string {
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  return origin
}

// OAuth 2.1 for MCP clients (docs/09 §4): discovery, PKCE authorization code consent and the
// device flow all issue Bearer tokens that the MCP endpoint accepts.
test("authorizes an MCP client with PKCE and connects to /wa-api/mcp", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = originOf(testInfo)

  const resource = await request.get(`${origin}/.well-known/oauth-protected-resource`)
  expect(resource.status()).toBe(200)
  const resourceMeta = (await resource.json()) as {
    resource: string
    authorization_servers: string[]
  }
  expect(resourceMeta.resource).toMatch(/^http:\/\/(localhost|127\.0\.0\.1):\d+\/wa-api\/mcp$/)
  const issuer = new URL(resourceMeta.resource).origin
  expect(resourceMeta.authorization_servers).toEqual([issuer])
  const metadata = await request.get(`${origin}/.well-known/oauth-authorization-server`)
  expect(metadata.status()).toBe(200)
  expect(await metadata.json()).toMatchObject({
    issuer,
    authorization_endpoint: `${issuer}/wa-admin/oauth/authorize`,
    token_endpoint: `${issuer}/wa-api/oauth/token`,
    registration_endpoint: `${issuer}/wa-api/oauth/register`,
    device_authorization_endpoint: `${issuer}/wa-api/oauth/device/code`,
    code_challenge_methods_supported: ["S256"],
  })

  const anonymous = await fetch(`${origin}/wa-api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
  })
  expect(anonymous.status).toBe(401)
  expect(anonymous.headers.get("www-authenticate")).toContain(
    "/.well-known/oauth-protected-resource",
  )

  const redirectUri = `${origin}/wa-admin/`
  const registered = await request.post(`${origin}/wa-api/oauth/register`, {
    data: {
      client_name: "Claude Desktop",
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
    },
  })
  expect(registered.status()).toBe(201)
  const client = (await registered.json()) as { client_id: string }
  const { verifier, challenge } = await pkce()

  const query = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "content",
    state: "state-123",
    code_challenge: challenge,
    code_challenge_method: "S256",
  })
  await page.goto(`${origin}/wa-admin/oauth/authorize?${query}`)
  await expect(page.locator("[data-oauth-client]")).toHaveText("Claude Desktop")
  await expect(page.locator("[data-oauth-scopes]")).toContainText("content")
  await page.getByRole("button", { name: "Approve" }).click()
  await page.waitForURL((url) => url.pathname === "/wa-admin/" && url.searchParams.has("code"))
  const callback = new URL(page.url())
  expect(callback.searchParams.get("state")).toBe("state-123")
  const code = callback.searchParams.get("code") ?? ""

  const token = await request.post(`${origin}/wa-api/oauth/token`, {
    headers: { "content-type": "application/x-www-form-urlencoded" },
    data: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: client.client_id,
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }).toString(),
  })
  expect(token.status()).toBe(200)
  const tokens = (await token.json()) as { access_token: string; token_type: string }
  expect(tokens.token_type).toBe("Bearer")

  const listed = await request.post(`${origin}/wa-api/mcp`, {
    headers: { authorization: `Bearer ${tokens.access_token}` },
    data: { jsonrpc: "2.0", id: 2, method: "tools/list" },
  })
  expect(listed.status()).toBe(200)
  const tools = (await listed.json()) as { result: { tools: { name: string }[] } }
  expect(tools.result.tools.map((tool) => tool.name)).toContain("content.list")
  expect(tools.result.tools.map((tool) => tool.name)).not.toContain("site.getInfo")
})

test("approves a device flow code from the admin screen", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000)
  const origin = originOf(testInfo)
  const registered = await request.post(`${origin}/wa-api/oauth/register`, {
    data: { client_name: "CLI agent", redirect_uris: ["http://localhost:8765/callback"] },
  })
  expect(registered.status()).toBe(201)
  const client = (await registered.json()) as { client_id: string }
  const started = await request.post(`${origin}/wa-api/oauth/device/code`, {
    data: { client_id: client.client_id, scope: "content" },
  })
  expect(started.status()).toBe(200)
  const device = (await started.json()) as {
    device_code: string
    user_code: string
    verification_uri: string
  }
  expect(device.verification_uri).toMatch(/\/wa-admin\/oauth\/device$/)

  await page.goto(
    `${origin}/wa-admin/oauth/device?user_code=${encodeURIComponent(device.user_code)}`,
  )
  await expect(page.locator("[data-oauth-client]")).toHaveText("CLI agent")
  await page.getByRole("button", { name: "Approve" }).click()
  await expect(page.getByText("Device approved. You can return to your terminal.")).toBeVisible()

  const token = await request.post(`${origin}/wa-api/oauth/token`, {
    headers: { "content-type": "application/x-www-form-urlencoded" },
    data: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      client_id: client.client_id,
      device_code: device.device_code,
    }).toString(),
  })
  expect(token.status()).toBe(200)
  const tokens = (await token.json()) as { access_token: string; scope: string }
  expect(tokens.access_token).toMatch(/^wa_/)
  expect(tokens.scope).toBe("content")
})

// Admin AI Access screen: dynamically registered clients are listed and can be revoked.
test("lists and revokes a registered MCP client", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000)
  const origin = originOf(testInfo)
  const registered = await request.post(`${origin}/wa-api/oauth/register`, {
    data: {
      client_name: "Temporary MCP client",
      redirect_uris: [`${origin}/wa-admin/`],
      token_endpoint_auth_method: "none",
    },
  })
  expect(registered.status()).toBe(201)
  const client = (await registered.json()) as { client_id: string }

  await page.goto("/wa-admin/tools/ai-access")
  const row = page.locator(`[data-oauth-client-row][data-client-id="${client.client_id}"]`)
  await expect(row).toBeVisible()
  await expect(row).toContainText("Temporary MCP client")
  await row.getByRole("button", { name: "Revoke" }).click()
  await expect(page.getByText("Client revoked.")).toBeVisible()
  await expect(row).toHaveCount(0)
})
