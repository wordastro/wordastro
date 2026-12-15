import {
  decideAuthorization,
  decideDeviceAuthorization,
  getDeviceRequest,
  readAuthorizationRequest,
} from "@wa/core"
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

interface TokenBody {
  access_token?: string
  refresh_token?: string
  token_type?: string
  expires_in?: number
  scope?: string
  error?: string
  error_description?: string
}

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

async function formToken(app: TestApp, fields: Record<string, string>) {
  return app.request("http://localhost/wa-api/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  })
}

vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("OAuth 2.1 API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("registers clients and exchanges a PKCE code for MCP tokens", async () => {
    db = await openDb()
    const { app, platform } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const userId = (await db.all("SELECT id FROM user LIMIT 1"))[0]?.id as string

    const badRedirect = await call(app, "/wa-api/oauth/register", {
      body: { client_name: "Bad", redirect_uris: ["http://example.com/callback"] },
    })
    expect(badRedirect.status).toBe(400)
    expect((await json<TokenBody>(badRedirect)).error).toBe("invalid_redirect_uri")

    const registered = await call(app, "/wa-api/oauth/register", {
      body: {
        client_name: "Claude Desktop",
        redirect_uris: ["http://127.0.0.1:33418/callback"],
        token_endpoint_auth_method: "none",
      },
    })
    expect(registered.status).toBe(201)
    const client = (await json<Record<string, unknown>>(registered)) as {
      client_id: string
      token_endpoint_auth_method: string
      grant_types: string[]
    }
    expect(client.token_endpoint_auth_method).toBe("none")
    expect(client.grant_types).toContain("urn:ietf:params:oauth:grant-type:device_code")

    const { verifier, challenge } = await pkce()
    const request = await readAuthorizationRequest(platform, {
      clientId: client.client_id,
      redirectUri: "http://127.0.0.1:33418/callback",
      responseType: "code",
      scope: "content",
      state: "xyz",
      codeChallenge: challenge,
      codeChallengeMethod: "S256",
    })
    const redirect = new URL(await decideAuthorization(platform, userId, request, true))
    expect(redirect.searchParams.get("state")).toBe("xyz")
    const code = redirect.searchParams.get("code") ?? ""
    expect(code).toMatch(/^wa_code_/)

    const wrongVerifier = await formToken(app, {
      grant_type: "authorization_code",
      client_id: client.client_id,
      code,
      redirect_uri: "http://127.0.0.1:33418/callback",
      code_verifier: base64url(crypto.getRandomValues(new Uint8Array(32))),
    })
    expect(wrongVerifier.status).toBe(400)
    expect((await json<TokenBody>(wrongVerifier)).error).toBe("invalid_grant")

    const tokenResponse = await formToken(app, {
      grant_type: "authorization_code",
      client_id: client.client_id,
      code,
      redirect_uri: "http://127.0.0.1:33418/callback",
      code_verifier: verifier,
    })
    expect(tokenResponse.status).toBe(200)
    expect(tokenResponse.headers.get("cache-control")).toBe("no-store")
    const tokens = await json<TokenBody>(tokenResponse)
    expect(tokens.token_type).toBe("Bearer")
    expect(tokens.scope).toBe("content")
    expect(tokens.access_token).toMatch(/^wa_/)
    expect(tokens.refresh_token).toMatch(/^wa_rt_/)

    const reused = await formToken(app, {
      grant_type: "authorization_code",
      client_id: client.client_id,
      code,
      redirect_uri: "http://127.0.0.1:33418/callback",
      code_verifier: verifier,
    })
    expect(reused.status).toBe(400)

    const listed = await call(app, "/wa-api/mcp", {
      headers: { authorization: `Bearer ${tokens.access_token}` },
      body: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    })
    expect(listed.status).toBe(200)
    const tools = (await json<{ result: { tools: { name: string }[] } }>(listed)).result.tools
    expect(tools.map((tool) => tool.name)).toContain("content.list")
    expect(tools.map((tool) => tool.name)).not.toContain("site.getInfo")

    const refreshed = await call(app, "/wa-api/oauth/token", {
      body: {
        grant_type: "refresh_token",
        client_id: client.client_id,
        refresh_token: tokens.refresh_token,
      },
    })
    expect(refreshed.status).toBe(200)
    const rotated = await json<TokenBody>(refreshed)
    expect(rotated.access_token).not.toBe(tokens.access_token)
    const oldRefresh = await call(app, "/wa-api/oauth/token", {
      body: {
        grant_type: "refresh_token",
        client_id: client.client_id,
        refresh_token: tokens.refresh_token,
      },
    })
    expect(oldRefresh.status).toBe(400)
  })

  it("approves a device flow request and polls for tokens", async () => {
    db = await openDb()
    const { app, platform } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const userId = (await db.all("SELECT id FROM user LIMIT 1"))[0]?.id as string

    const registered = await call(app, "/wa-api/oauth/register", {
      body: { client_name: "CLI agent", redirect_uris: ["http://localhost:8765/cb"] },
    })
    const clientId = ((await registered.json()) as { client_id: string }).client_id

    const started = await call(app, "/wa-api/oauth/device/code", {
      body: { client_id: clientId, scope: "content" },
    })
    expect(started.status).toBe(200)
    const device = (await json<Record<string, unknown>>(started)) as {
      device_code: string
      user_code: string
      verification_uri: string
      verification_uri_complete: string
      interval: number
    }
    expect(device.user_code).toMatch(/^[A-Z]{4}-[A-Z]{4}$/)
    expect(device.verification_uri).toContain("/wa-admin/oauth/device")
    expect(device.verification_uri_complete).toContain(device.user_code)

    const pending = await call(app, "/wa-api/oauth/token", {
      body: {
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        client_id: clientId,
        device_code: device.device_code,
      },
    })
    expect(pending.status).toBe(400)
    expect((await json<TokenBody>(pending)).error).toBe("authorization_pending")

    const view = await getDeviceRequest(platform, device.user_code)
    expect(view).toMatchObject({ clientName: "CLI agent", scope: "content", status: "pending" })
    expect(await decideDeviceAuthorization(platform, userId, device.user_code, true)).toBe(true)
    expect(await decideDeviceAuthorization(platform, userId, device.user_code, true)).toBe(false)

    const approved = await call(app, "/wa-api/oauth/token", {
      body: {
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        client_id: clientId,
        device_code: device.device_code,
      },
    })
    expect(approved.status).toBe(200)
    const tokens = await json<TokenBody>(approved)
    expect(tokens.access_token).toMatch(/^wa_/)
    expect(tokens.scope).toBe("content")

    const again = await call(app, "/wa-api/oauth/token", {
      body: {
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        client_id: clientId,
        device_code: device.device_code,
      },
    })
    expect((await json<TokenBody>(again)).error).toBe("expired_token")

    const unauthorized = await call(app, "/wa-api/mcp", {
      body: { jsonrpc: "2.0", id: 1, method: "initialize" },
    })
    expect(unauthorized.status).toBe(401)
    expect(admin).toContain("wa.session=")
  })
})
