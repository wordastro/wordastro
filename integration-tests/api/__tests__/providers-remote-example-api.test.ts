import { createProviderRegistry, issueCallbackToken, registerRemoteProvider } from "@wa/core"
import { options } from "@wa/db"
import { afterEach, expect, it } from "vitest"
import worker from "../../../examples/remote-email-provider/worker.ts"
import { call, describeEachTarget, json, openAuthApp, SITE, type TestDb } from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string }
}

const secret = "example-provider-secret"
const silent = { warn() {} }

await describeEachTarget("remote email example provider API", (openDb) => {
  let db: TestDb
  const originalFetch = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = originalFetch
    db?.close()
  })

  it("runs the example worker in-process and accepts its scoped callbacks", async () => {
    db = await openDb()
    const { app, platform } = await openAuthApp(db, {
      secrets: {
        WA_ENCRYPTION_KEY: "callback-key",
        REMOTE_PROVIDER_SECRET: secret,
      },
    })
    const waitUntil: Promise<unknown>[] = []
    const callbackUrls: string[] = []
    const callbackTokens: string[] = []
    globalThis.fetch = (async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
      callbackUrls.push(url)
      callbackTokens.push(new Headers(init?.headers).get("authorization") ?? "")
      return app.request(url, init)
    }) as typeof fetch

    const env = { WA_PROVIDER_SECRET: secret, WA_CALLBACK_URL: `${SITE}/wa-api/providers/callback` }
    const workerFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
      return worker.fetch(new Request(url, init), env, {
        waitUntil: (promise) => waitUntil.push(promise),
      })
    }
    const registry = createProviderRegistry({ log: silent })
    await registerRemoteProvider(registry, db.database.client, platform.secrets, {
      pluginId: "acme-mail",
      ref: "email@1",
      endpoint: "https://provider.example.com",
      secretRef: "REMOTE_PROVIDER_SECRET",
      fetch: workerFetch,
    })
    await Promise.all(waitUntil)
    expect(callbackUrls).toHaveLength(0)
    expect(registry.providerIds("email@1")).toContain("acme-mail")

    await db.database.client
      .insert(options)
      .values({ key: "provider:email@1", value: "acme-mail", autoload: true })
    waitUntil.length = 0
    const sent = await registry
      .bind(platform)
      .providers.email.send({ to: "a@example.com", subject: "Hello", text: "Body" })
    expect((sent as { id: string }).id).toMatch(/^remote-/)
    await Promise.all(waitUntil)
    expect(callbackUrls).toHaveLength(1)
    expect(callbackUrls.every((url) => url === `${SITE}/wa-api/providers/callback`)).toBe(true)
    expect(callbackTokens.every((value) => value.startsWith("Bearer "))).toBe(true)

    const logged = await db.all("SELECT action, object_id, meta FROM audit_log WHERE action = ?", [
      "provider.callback.log",
    ])
    expect(logged).toHaveLength(1)
    expect(logged.every((row) => row.object_id === "acme-mail")).toBe(true)
    expect(String(logged[0]?.meta)).toContain("Hello")

    const key = await platform.secrets.activeEncryptionKey()
    const valid = await issueCallbackToken(key, {
      providerId: "acme-mail",
      permissions: ["log"],
    })
    const accepted = await call(app, "/wa-api/providers/callback", {
      headers: { Authorization: `Bearer ${valid}` },
      body: { action: "log", data: { note: "direct callback" } },
    })
    expect(accepted.status).toBe(200)
    expect((await json<Envelope<{ logged: boolean }>>(accepted)).data.logged).toBe(true)
    const audit = await db.all(
      "SELECT object_id, meta FROM audit_log WHERE action = ? ORDER BY created_at",
      ["provider.callback.log"],
    )
    expect(audit).toHaveLength(2)
    expect(String(audit[1]?.meta)).toContain('"pid":"acme-mail"')

    const tampered = valid.slice(0, -1) + (valid.endsWith("0") ? "1" : "0")
    const rejected = await call(app, "/wa-api/providers/callback", {
      headers: { Authorization: `Bearer ${tampered}` },
      body: { action: "log", data: {} },
    })
    expect(rejected.status).toBe(401)
    expect((await json<Envelope>(rejected)).error?.code).toBe("PROVIDER_SIGNATURE_INVALID")
  })
})
