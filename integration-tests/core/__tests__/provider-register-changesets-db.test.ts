import {
  HookEngine,
  mergeChangeset,
  proposeChangeset,
  providerRegistryFor,
  revertChangeset,
  type ServiceContext,
  selectProvider,
} from "@wa/core"
import { migrate, options } from "@wa/db"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb, testPlatform } from "../../helpers"

const secret = "remote-provider-secret"
const payload = {
  pluginId: "acme-mail",
  contract: "email@1",
  endpoint: "https://provider.example.com",
  secretRef: "REMOTE_PROVIDER_SECRET",
}

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" },
  })
}

function adminContext(platform: ServiceContext["platform"], ai = false): ServiceContext {
  const registry = providerRegistryFor(platform)
  return {
    platform,
    hooks: new HookEngine(),
    user: {
      id: "admin-1",
      role: "administrator",
      capabilities: new Set(["settings:manage"]),
    },
    providers: registry.bind(platform).providers,
    origin: { source: "api" },
    ai,
  }
}

await describeEachTarget("provider_register changesets", (open) => {
  let db: TestDb
  const originalFetch = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = originalFetch
    db?.close()
  })

  async function setup(secrets: Record<string, string> = {}) {
    db = await open()
    await migrate(db.database)
    return testPlatform(db, {
      secrets: { WA_ENCRYPTION_KEY: "callback-key", REMOTE_PROVIDER_SECRET: secret, ...secrets },
    })
  }

  it("rejects missing secrets and invalid endpoints at propose time", async () => {
    const { platform } = await setup()
    const ctx = adminContext(platform)
    const missingSecret = await proposeChangeset(ctx, {
      kind: "provider_register",
      payload: { ...payload, secretRef: "MISSING_PROVIDER_SECRET" },
      source: "user",
    }).catch((error) => error)
    expect(missingSecret).toMatchObject({ status: 422, code: "PROVIDER_UNAVAILABLE" })

    const badEndpoint = await proposeChangeset(ctx, {
      kind: "provider_register",
      payload: { ...payload, endpoint: "http://example.com" },
      source: "user",
    }).catch((error) => error)
    expect(badEndpoint).toMatchObject({ status: 422, code: "PROVIDER_UNAVAILABLE" })

    const badContract = await proposeChangeset(ctx, {
      kind: "provider_register",
      payload: { ...payload, contract: "email@9" },
      source: "user",
    }).catch((error) => error)
    expect(badContract).toMatchObject({ status: 422, code: "CONTRACT_VERSION_UNSUPPORTED" })

    const rows = await db.all("SELECT id FROM changesets")
    expect(rows).toEqual([])
  })

  it("merges and reverts a remote provider registration, falling back to the built-in default", async () => {
    const { platform } = await setup()
    const ctx = adminContext(platform)
    globalThis.fetch = (async () => jsonResponse({ id: "remote-1" })) as typeof fetch

    const proposed = await proposeChangeset(ctx, {
      kind: "provider_register",
      payload,
      source: "ai",
    })
    expect(proposed.changeset).toMatchObject({
      kind: "provider_register",
      target: "acme-mail:email@1",
      status: "pending",
      source: "ai",
    })
    expect(JSON.stringify(proposed.changeset.diff)).not.toContain(secret)

    const merged = await mergeChangeset(ctx, proposed.changeset.id)
    expect(merged.status).toBe("merged")
    const rows = await db.all(
      "SELECT plugin_id, contract, major, kind, endpoint, secret_ref, status FROM providers",
    )
    expect(rows).toEqual([
      {
        plugin_id: "acme-mail",
        contract: "email",
        major: 1,
        kind: "remote",
        endpoint: "https://provider.example.com",
        secret_ref: "REMOTE_PROVIDER_SECRET",
        status: "active",
      },
    ])
    const registry = providerRegistryFor(platform)
    expect(registry.providerIds("email@1")).toContain("acme-mail")
    await db.database.client
      .insert(options)
      .values({ key: "provider:email@1", value: "acme-mail", autoload: true })
    expect(await registry.bind(platform).active("email")).toBe("acme-mail")

    const reverted = await revertChangeset(ctx, proposed.changeset.id)
    expect(reverted.status).toBe("reverted")
    const disabled = await db.all("SELECT status FROM providers WHERE plugin_id = ?", ["acme-mail"])
    expect(disabled).toEqual([{ status: "disabled" }])
    expect(registry.providerIds("email@1")).not.toContain("acme-mail")
    const optionRows = await db.all("SELECT value FROM options WHERE key = ?", ["provider:email@1"])
    expect(optionRows).toEqual([{ value: JSON.stringify("core-mailer") }])
    expect(await registry.bind(platform).active("email")).toBe("core-mailer")
  })

  it("keeps the changeset pending when conformance fails", async () => {
    const { platform } = await setup()
    const ctx = adminContext(platform)
    globalThis.fetch = (async () => jsonResponse({ wrong: true })) as typeof fetch

    const proposed = await proposeChangeset(ctx, {
      kind: "provider_register",
      payload,
      source: "user",
    })
    const error = await mergeChangeset(ctx, proposed.changeset.id).catch((reason) => reason)
    expect(error).toMatchObject({ code: "CONTRACT_CONFORMANCE_FAILED" })
    const rows = await db.all("SELECT status FROM changesets WHERE id = ?", [proposed.changeset.id])
    expect(rows).toEqual([{ status: "pending" }])
    expect(await db.all("SELECT id FROM providers")).toEqual([])
  })

  it("refreshes another isolate's registry after a remote registration", async () => {
    const { platform } = await setup()
    const secrets = { WA_ENCRYPTION_KEY: "callback-key", REMOTE_PROVIDER_SECRET: secret }
    const isolateB = testPlatform(db, { secrets }).platform
    const isolateC = testPlatform(db, { secrets }).platform
    const isolateD = testPlatform(db, { secrets }).platform
    await providerRegistryFor(isolateB).ready()
    await providerRegistryFor(isolateC).ready()
    await providerRegistryFor(isolateD).ready()

    globalThis.fetch = (async () => jsonResponse({ id: "remote-1" })) as typeof fetch
    const proposed = await proposeChangeset(adminContext(platform), {
      kind: "provider_register",
      payload,
      source: "user",
    })
    await mergeChangeset(adminContext(platform), proposed.changeset.id)

    const registryB = providerRegistryFor(isolateB)
    expect(registryB.providerIds("email@1")).not.toContain("acme-mail")
    const selection = await proposeChangeset(adminContext(isolateB), {
      kind: "provider_select",
      payload: { contract: "email@1", providerId: "acme-mail" },
      source: "user",
    })
    expect(selection.changeset).toMatchObject({ kind: "provider_select", status: "pending" })

    expect(providerRegistryFor(isolateC).providerIds("email@1")).not.toContain("acme-mail")
    const selected = await selectProvider(adminContext(isolateC), "email@1", "acme-mail")
    expect(selected.providers).toContain("acme-mail")
    expect(selected.active).toBe("acme-mail")

    expect(providerRegistryFor(isolateD).providerIds("email@1")).not.toContain("acme-mail")
    const result = await providerRegistryFor(isolateD).bind(isolateD).providers.email.send({
      to: "a@example.com",
      subject: "Hi",
      text: "Body",
    })
    expect(result).toEqual({ id: "remote-1" })
  })

  it("allows AI proposals but refuses an AI merge", async () => {
    const { platform } = await setup()
    globalThis.fetch = (async () => jsonResponse({ id: "remote-1" })) as typeof fetch

    const proposed = await proposeChangeset(adminContext(platform, true), {
      kind: "provider_register",
      payload,
      source: "ai",
    })
    expect(proposed.changeset.source).toBe("ai")
    const error = await mergeChangeset(adminContext(platform, true), proposed.changeset.id).catch(
      (reason) => reason,
    )
    expect(error).toMatchObject({ status: 403, code: "FORBIDDEN" })
    const rows = await db.all("SELECT status FROM changesets WHERE id = ?", [proposed.changeset.id])
    expect(rows).toEqual([{ status: "pending" }])
  })
})
