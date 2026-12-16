import type { Platform } from "@wa/platform"
import { describe, expect, it } from "vitest"
import { MAX_DEFINITION_QUERIES, resolveTemplate, runDefinitionAction } from "./interpreter.ts"
import { type DefinitionBody, definitionBodySchema } from "./schema.ts"

function fakePlatform(input?: { inserted?: unknown[] }) {
  const inserted = input?.inserted ?? []
  const chain = {
    from: () => chain,
    where: () => chain,
    orderBy: () => chain,
    limit: () => Promise.resolve([]),
  }
  const platform = {
    db: {
      client: {
        select: () => chain,
        insert: () => ({
          values: (value: unknown) => {
            inserted.push(value)
            return Promise.resolve({})
          },
        }),
      },
    },
  } as unknown as Platform
  return { platform, inserted }
}

function parse(steps: unknown): DefinitionBody {
  return definitionBodySchema.parse({
    id: "test-plugin",
    name: "Test",
    version: 1,
    collections: { entries: { fields: [{ name: "name", type: "text", required: true }] } },
    actions: { run: { public: true, steps } },
  })
}

describe("resolveTemplate", () => {
  it("replaces {{path}} templates and resolves $. paths", () => {
    const data = { input: { name: "Ada" }, results: [[{ id: "r1" }]] }
    expect(resolveTemplate("New message from {{input.name}}", data)).toBe("New message from Ada")
    expect(resolveTemplate("{{results.0.0.id}}", data)).toBe("r1")
    expect(resolveTemplate("$.input.name", data)).toBe("Ada")
    expect(resolveTemplate({ nested: ["{{input.name}}"] }, data)).toEqual({ nested: ["Ada"] })
  })
})

describe("runDefinitionAction", () => {
  it("enforces the 200 step limit", async () => {
    const { platform } = fakePlatform()
    const steps = Array.from({ length: 201 }, () => ({ emit: "tick" }))
    await expect(
      runDefinitionAction(platform, parse(steps), "run", {}, { pluginId: "test-plugin" }),
    ).rejects.toMatchObject({ code: "DEFINITION_STEP_LIMIT" })
  })

  it("enforces the 20 query limit", async () => {
    const { platform } = fakePlatform()
    const steps = Array.from({ length: MAX_DEFINITION_QUERIES + 1 }, () => ({
      query: "entries",
    }))
    await expect(
      runDefinitionAction(platform, parse(steps), "run", {}, { pluginId: "test-plugin" }),
    ).rejects.toMatchObject({ code: "DEFINITION_STEP_LIMIT" })
  })

  it("validates input, strips unknown keys and inserts through $.input", async () => {
    const { platform, inserted } = fakePlatform()
    const body = parse([
      { validate: "entries" },
      { insert: "entries", data: "$.input" },
      { emit: "record.created" },
      { respond: { ok: true } },
    ])
    const result = await runDefinitionAction(
      platform,
      body,
      "run",
      { name: "Ada", extra: "dropped" },
      { pluginId: "test-plugin" },
    )
    expect(result).toEqual({ response: { ok: true }, events: ["record.created"] })
    expect((inserted[0] as { data: unknown }).data).toEqual({ name: "Ada" })
  })

  it("strips CR/LF from email headers and fails when no recipient exists", async () => {
    const sent: Record<string, unknown>[] = []
    const { platform } = fakePlatform()
    ;(platform as unknown as { mailer: { send: (m: unknown) => Promise<unknown> } }).mailer = {
      send: (message) => {
        sent.push(message as Record<string, unknown>)
        return Promise.resolve({ id: "ok" })
      },
    }
    let selects = 0
    ;(platform.db.client as unknown as { select: () => unknown }).select = () => {
      selects += 1
      const current = selects
      const chain = {
        from: () => chain,
        where: () => chain,
        orderBy: () => chain,
        limit: () => Promise.resolve(current === 1 ? [{ value: "owner@example.com" }] : []),
      }
      return chain
    }
    const body = parse([
      { validate: "entries" },
      {
        call: "email.send",
        input: {
          subject: "New from {{input.name}}",
          text: "hi",
          replyTo: "{{input.name}}",
        },
      },
    ])
    await runDefinitionAction(
      platform,
      body,
      "run",
      { name: "Ada\r\nBcc: x@y" },
      { pluginId: "test-plugin" },
    )
    expect(sent[0]).toMatchObject({
      to: "owner@example.com",
      subject: "New from Ada Bcc: x@y",
      replyTo: "Ada Bcc: x@y",
    })
    expect(sent[0]?.subject).not.toMatch(/[\r\n]/)

    const noAdmin = fakePlatform()
    const emptyChain = {
      from: () => emptyChain,
      where: () => emptyChain,
      orderBy: () => emptyChain,
      limit: () => Promise.resolve([]),
    }
    ;(noAdmin.platform.db.client as unknown as { select: () => unknown }).select = () => emptyChain
    const literal = parse([{ call: "email.send", input: { subject: "x" } }])
    await expect(
      runDefinitionAction(noAdmin.platform, literal, "run", {}, { pluginId: "test-plugin" }),
    ).rejects.toMatchObject({ status: 500, code: "PROVIDER_UNAVAILABLE" })
  })

  it("returns 422 VALIDATION_ERROR with field messages", async () => {
    const { platform } = fakePlatform()
    const body = parse([{ validate: "entries" }])
    await expect(
      runDefinitionAction(platform, body, "run", {}, { pluginId: "test-plugin" }),
    ).rejects.toMatchObject({
      status: 422,
      code: "VALIDATION_ERROR",
      fields: { name: expect.any(String) },
    })
  })
})
