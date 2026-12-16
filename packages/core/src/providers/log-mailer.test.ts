import type { Platform } from "@wa/platform"
import { describe, expect, it } from "vitest"
import { runConformance } from "../contracts/conformance.ts"
import { emailContract } from "../contracts/email.ts"
import { createLogMailer } from "./log-mailer.ts"
import { createProviderRegistry } from "./registry.ts"

interface Row {
  id?: string
  action?: string
  objectKind?: string
  objectId?: string | null
  meta?: Record<string, unknown>
}

function fakePlatform(optionValue?: unknown): { platform: Platform; rows: Row[] } {
  const rows: Row[] = []
  const client = {
    insert: () => ({
      values: async (row: Row) => {
        rows.push(row)
      },
    }),
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => (optionValue === undefined ? [] : [{ value: optionValue }]),
        }),
      }),
    }),
  }
  return { platform: { db: { client } } as unknown as Platform, rows }
}

const silent = { warn() {} }

describe("core-log-mailer", () => {
  it("passes the email@1 conformance cases and records mail.logged rows", async () => {
    const { platform, rows } = fakePlatform()
    const result = await runConformance(emailContract, createLogMailer(platform))
    expect(result).toEqual({ ok: true, failures: [] })
    expect(rows).toHaveLength(3)
    for (const row of rows) {
      expect(row.action).toBe("mail.logged")
      expect(row.objectKind).toBe("mail")
      expect(row.objectId).toBe("a@example.com")
      expect(row.meta).not.toHaveProperty("attachments")
    }
    expect(rows[0]?.meta).toEqual({
      to: ["a@example.com"],
      cc: [],
      bcc: [],
      subject: "Hello",
      text: "Body",
    })
  })

  it("records cc/bcc and truncates text to 500 characters", async () => {
    const { platform, rows } = fakePlatform()
    const long = "x".repeat(600)
    const impl = createLogMailer(platform)
    const result = await impl.send?.({
      to: [{ email: "first@example.com", name: "First" }, "second@example.com"],
      cc: "copy@example.com",
      bcc: ["secret@example.com"],
      subject: "Hi",
      text: long,
    })
    expect(result).toEqual({ id: expect.any(String) })
    expect(rows[0]?.objectId).toBe("first@example.com")
    expect(rows[0]?.meta).toEqual({
      to: ["first@example.com", "second@example.com"],
      cc: ["copy@example.com"],
      bcc: ["secret@example.com"],
      subject: "Hi",
      text: "x".repeat(500),
    })
  })

  it("is listed alongside core-mailer while core-mailer stays the default", async () => {
    const registry = createProviderRegistry({ log: silent })
    expect(registry.providerIds("email@1")).toEqual(["core-mailer", "core-log-mailer"])
    const { platform, rows } = fakePlatform("core-log-mailer")
    const binding = registry.bind(platform)
    expect(await binding.active("email")).toBe("core-log-mailer")
    const sent = await binding.providers.email.send({ to: "a@example.com", subject: "Hi" })
    expect(sent).toEqual({ id: expect.any(String) })
    expect(rows).toHaveLength(1)
    expect(rows[0]?.action).toBe("mail.logged")
  })
})
