import {
  createProviderRegistry,
  issueCallbackToken,
  loadRemoteProviders,
  registerRemoteProvider,
  verifySignature,
} from "@wa/core"
import { afterEach, expect, it } from "vitest"
import { call, describeEachTarget, json, openAuthApp, type TestDb } from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string }
}

const silent = { warn() {} }
const secret = "remote-provider-secret"

function remoteFetch(calls: string[]): typeof fetch {
  return async (request, init) => {
    const url = String(request)
    calls.push(url)
    const body = String(init?.body ?? "")
    const signature = new Headers(init?.headers).get("X-WA-Signature") ?? ""
    await verifySignature(secret, signature, body, Math.floor(Date.now() / 1000))
    return new Response(JSON.stringify({ id: "remote-1" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    })
  }
}

await describeEachTarget("remote provider API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("registers a remote provider and accepts scoped callbacks", async () => {
    db = await openDb()
    const { app, platform } = await openAuthApp(db, {
      secrets: {
        WA_ENCRYPTION_KEY: "callback-key",
        REMOTE_PROVIDER_SECRET: secret,
      },
    })
    const registry = createProviderRegistry({ log: silent })
    const calls: string[] = []
    await registerRemoteProvider(registry, db.database.client, platform.secrets, {
      pluginId: "acme-mail",
      ref: "email@1",
      endpoint: "https://provider.example.com",
      secretRef: "REMOTE_PROVIDER_SECRET",
      fetch: remoteFetch(calls),
    })
    expect(calls).toHaveLength(3)
    expect(registry.providerIds("email@1")).toContain("acme-mail")

    const rows = await db.all("SELECT plugin_id, kind, endpoint, secret_ref, status FROM providers")
    expect(rows).toEqual([
      {
        plugin_id: "acme-mail",
        kind: "remote",
        endpoint: "https://provider.example.com",
        secret_ref: "REMOTE_PROVIDER_SECRET",
        status: "active",
      },
    ])

    const loaded = createProviderRegistry({ log: silent })
    await loadRemoteProviders(loaded, db.database.client, platform.secrets)
    expect(loaded.providerIds("email@1")).toContain("acme-mail")

    const key = await platform.secrets.activeEncryptionKey()
    const valid = await issueCallbackToken(key, {
      providerId: "acme-mail",
      permissions: ["log"],
    })
    const accepted = await call(app, "/wa-api/providers/callback", {
      headers: { Authorization: `Bearer ${valid}` },
      body: { action: "log", data: { note: "provider called back" } },
    })
    expect(accepted.status).toBe(200)
    expect((await json<Envelope<{ logged: boolean }>>(accepted)).data.logged).toBe(true)
    const audit = await db.all(
      "SELECT action, object_kind, object_id, meta FROM audit_log WHERE action = ?",
      ["provider.callback.log"],
    )
    expect(audit).toHaveLength(1)
    expect(audit[0]?.object_kind).toBe("provider")
    expect(audit[0]?.object_id).toBe("acme-mail")
    expect(String(audit[0]?.meta)).toContain("provider called back")

    const expired = await issueCallbackToken(key, {
      providerId: "acme-mail",
      permissions: ["log"],
      ttl: -10,
    })
    const expiredResponse = await call(app, "/wa-api/providers/callback", {
      headers: { Authorization: `Bearer ${expired}` },
      body: { action: "log", data: {} },
    })
    expect(expiredResponse.status).toBe(401)
    expect((await json<Envelope>(expiredResponse)).error?.code).toBe("PROVIDER_SIGNATURE_INVALID")

    const outOfScope = await issueCallbackToken(key, {
      providerId: "acme-mail",
      permissions: ["email:send"],
    })
    const forbidden = await call(app, "/wa-api/providers/callback", {
      headers: { Authorization: `Bearer ${outOfScope}` },
      body: { action: "log", data: {} },
    })
    expect(forbidden.status).toBe(403)
    expect((await json<Envelope>(forbidden)).error?.code).toBe("FORBIDDEN")

    const unknownAction = await call(app, "/wa-api/providers/callback", {
      headers: { Authorization: `Bearer ${valid}` },
      body: { action: "delete", data: {} },
    })
    expect(unknownAction.status).toBe(400)
  })
})
