import { createProviderRegistry, providerRegistryFor } from "@wa/core"
import { migrate, options, providers } from "@wa/db"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb, testPlatform } from "../../helpers"

const now = "2026-01-01T00:00:00.000Z"

await describeEachTarget("provider storage", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("migrates providers and the jobs flow columns", async () => {
    db = await open()
    await migrate(db.database)
    const tables = await db.all("SELECT name FROM sqlite_master WHERE type = 'table'")
    expect(tables.map((row) => String(row.name))).toContain("providers")
    const columns = await db.all("PRAGMA table_info('jobs')")
    const names = columns.map((row) => String(row.name))
    expect(names).toContain("idempotency_key")
    expect(names).toContain("flow_id")

    const client = db.database.client
    await client.insert(providers).values({
      id: "p1",
      pluginId: "core-mailer",
      contract: "email",
      major: 1,
      createdAt: now,
      updatedAt: now,
    })
    await expect(
      client.insert(providers).values({
        id: "p2",
        pluginId: "core-mailer",
        contract: "email",
        major: 1,
        createdAt: now,
        updatedAt: now,
      }),
    ).rejects.toThrow()

    for (const id of ["j1", "j2"]) {
      await db.all(
        "INSERT INTO jobs (id, hook, scheduled_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        [id, "provider:email.send", now, now, now],
      )
    }
    await db.all("UPDATE jobs SET idempotency_key = ? WHERE id = ?", ["key-1", "j1"])
    await expect(
      db.all("UPDATE jobs SET idempotency_key = ? WHERE id = ?", ["key-1", "j2"]),
    ).rejects.toThrow()
    await db.all("UPDATE jobs SET idempotency_key = ? WHERE id = ?", ["key-2", "j2"])
  })

  it("selects a provider from the options table and falls back to core-mailer", async () => {
    db = await open()
    await migrate(db.database)
    const { platform, sent } = testPlatform(db, { mail: true })
    const registry = createProviderRegistry({ log: { warn() {} } })
    const first = await registry
      .bind(platform)
      .providers.email.send({ to: "a@example.com", subject: "One" })
    expect(first.id).toBe("test-1")
    expect(sent).toHaveLength(1)

    const calls: unknown[] = []
    registry.register("email@1", "custom", {
      async send(input) {
        calls.push(input)
        return { id: "custom-1" }
      },
    })
    await db.database.client
      .insert(options)
      .values({ key: "provider:email@1", value: "custom", autoload: true })
    const second = await registry
      .bind(platform)
      .providers.email.send({ to: "a@example.com", subject: "Two" })
    expect(second.id).toBe("custom-1")
    expect(calls).toHaveLength(1)
    expect(sent).toHaveLength(1)

    const plain = providerRegistryFor(platform)
    expect(await plain.bind(platform).active("email")).toBe("custom")
  })
})
