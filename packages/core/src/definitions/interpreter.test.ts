import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { definitionRecords, jobs, migrate, providerFlows } from "@wa/db"
import type { Platform } from "@wa/platform"
import { node } from "@wa/platform/node"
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

  it("starts matching definition flows and queues their first step after inserts", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wa-def-flow-"))
    const platform = await node({
      db: { url: `file:${join(dir, "test.db")}` },
      storage: { kind: "local", dir: join(dir, "media") },
      images: false,
      mail: false,
    }).create()
    try {
      await migrate(platform.db)
      const flowBody: DefinitionBody = {
        ...parse([
          { validate: "entries" },
          { insert: "entries", data: "$.input" },
          { emit: "contact.received" },
        ]),
        flows: [
          {
            flow: "contact.notify-admin@1",
            on: "contact.received",
            steps: [{ call: "email.send", input: { to: "owner@example.com", subject: "New" } }],
          },
        ],
      }
      await runDefinitionAction(
        platform,
        flowBody,
        "run",
        { name: "Ada" },
        { pluginId: "test-plugin" },
      )
      const flows = await platform.db.client.select().from(providerFlows)
      const queued = await platform.db.client.select().from(jobs)
      expect(flows).toHaveLength(1)
      expect(flows[0]).toMatchObject({
        flow: "contact.notify-admin@1",
        triggerEvent: "contact.received",
        step: 0,
        status: "running",
      })
      expect(queued).toHaveLength(1)
      expect(queued[0]).toMatchObject({
        hook: "provider:email@1.send",
        flowId: flows[0]?.id,
        idempotencyKey: `${flows[0]?.id}:0`,
        status: "queued",
      })
      const [record] = await platform.db.client.select().from(definitionRecords)
      const stored = flows[0]?.data as Record<string, unknown>
      expect(stored).toMatchObject({
        input: { name: "Ada" },
        record: { name: "Ada" },
        recordId: record?.id,
        eventId: record?.id,
      })
      expect(flows[0]?.id).toBe(`contact.notify-admin@1:${record?.id ?? ""}`)
    } finally {
      await platform.dispose?.()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it("requires a user for member actions and exposes user data", async () => {
    const { platform, inserted } = fakePlatform()
    const body = definitionBodySchema.parse({
      id: "test-plugin",
      name: "Test",
      version: 1,
      collections: { entries: { fields: [{ name: "name", type: "text", required: true }] } },
      actions: {
        run: {
          access: "member",
          steps: [
            { validate: "entries" },
            { insert: "entries", data: "$.input" },
            { respond: { email: "$.user.email", greeting: "Hello {{user.name}}" } },
          ],
        },
      },
    })
    await expect(
      runDefinitionAction(platform, body, "run", { name: "Ada" }, { pluginId: "test-plugin" }),
    ).rejects.toMatchObject({ status: 401, code: "AUTH_REQUIRED" })
    const result = await runDefinitionAction(
      platform,
      body,
      "run",
      { name: "Ada" },
      {
        pluginId: "test-plugin",
        user: { id: "u1", email: "ada@example.com", name: "Ada" },
      },
    )
    expect(result.response).toEqual({ email: "ada@example.com", greeting: "Hello Ada" })
    expect(inserted[0]).toMatchObject({ userId: "u1" })
  })

  it("does not expose user data to public actions", async () => {
    const { platform, inserted } = fakePlatform()
    const body = parse([
      { validate: "entries" },
      { insert: "entries", data: "$.input" },
      { respond: { name: "{{user.name}}" } },
    ])
    const result = await runDefinitionAction(
      platform,
      body,
      "run",
      { name: "Ada" },
      { pluginId: "test-plugin", user: { id: "u1", email: "a@b.c", name: "Ada" } },
    )
    expect(result.response).toEqual({ name: "" })
    expect(inserted[0]).toMatchObject({ userId: "u1" })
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
