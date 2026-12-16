import {
  createProviderRegistry,
  registerPluginProviders,
  unregisterPluginProviders,
} from "@wa/core"
import { migrate, options } from "@wa/db"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb, testPlatform } from "../../helpers"

const silent = { warn() {} }

await describeEachTarget("plugin provider registration", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("registers, stores the row idempotently and falls back to the built-in default on unregister", async () => {
    db = await open()
    await migrate(db.database)
    const { platform, sent } = testPlatform(db, { mail: true })
    const registry = createProviderRegistry({ log: silent })
    const client = db.database.client
    const provides = {
      "email@1": {
        async send() {
          return { id: "smtp-1" }
        },
      },
    }

    await registerPluginProviders(registry, client, "smtp", provides)
    await registerPluginProviders(registry, client, "smtp", provides)

    const rows = await db.all(
      "SELECT id, plugin_id, contract, major, kind, status, conformance_at, conformance_result FROM providers",
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      plugin_id: "smtp",
      contract: "email",
      major: 1,
      kind: "native",
      status: "active",
    })
    expect(rows[0]?.conformance_at).toBeTruthy()
    expect(String(rows[0]?.conformance_result)).toContain('"ok":true')
    expect(registry.providerIds("email@1")).toContain("smtp")

    await client.insert(options).values({ key: "provider:email@1", value: "smtp", autoload: true })
    const selected = await registry
      .bind(platform)
      .providers.email.send({ to: "a@example.com", subject: "One" })
    expect(selected.id).toBe("smtp-1")
    expect(sent).toHaveLength(0)

    await unregisterPluginProviders(registry, client, "smtp")

    expect(registry.providerIds("email@1")).toEqual(["core-mailer", "core-log-mailer"])
    const disabled = await db.all("SELECT status FROM providers WHERE plugin_id = ?", ["smtp"])
    expect(disabled).toEqual([{ status: "disabled" }])
    const optionRows = await db.all("SELECT key FROM options WHERE key = ?", ["provider:email@1"])
    expect(optionRows).toEqual([])

    const fallback = await registry
      .bind(platform)
      .providers.email.send({ to: "a@example.com", subject: "Two" })
    expect(fallback.id).toBe("test-1")
    expect(sent).toHaveLength(1)
  })

  it("leaves registry and table untouched when conformance fails", async () => {
    db = await open()
    await migrate(db.database)
    const registry = createProviderRegistry({ log: silent })
    const client = db.database.client

    const error = await registerPluginProviders(registry, client, "broken", {
      "email@1": {
        async send() {
          return { wrong: true }
        },
      },
    }).catch((reason) => reason)

    expect(error).toMatchObject({ code: "CONTRACT_CONFORMANCE_FAILED" })
    expect(registry.providerIds("email@1")).toEqual(["core-mailer", "core-log-mailer"])
    const rows = await db.all("SELECT id FROM providers")
    expect(rows).toEqual([])
  })
})
