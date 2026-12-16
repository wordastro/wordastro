import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { changesets, definitions, ensureCoreContent, entries, migrate, nowIso, ulid } from "@wa/db"
import type { Platform } from "@wa/platform"
import { node } from "@wa/platform/node"
import { eq } from "drizzle-orm"
import { afterEach, describe, expect, it, vi } from "vitest"
import contactForm from "../definitions/fixtures/contact-form.json" with { type: "json" }
import { HookEngine } from "../hooks/engine.ts"
import { agentChatWithTransport, MAX_AGENT_ROUNDS } from "./ai-agent.ts"
import { completeAgentTurn, parseAgentReply, WORKERS_AI_MODEL } from "./ai-transport.ts"
import type { ServiceContext } from "./context.ts"
import { createEntry } from "./entries.ts"

const context = (platform: Platform, capabilities: string[] = []): ServiceContext =>
  ({
    platform,
    user: { id: "u1", role: "administrator", capabilities: new Set(capabilities) },
    hooks: new HookEngine(),
    origin: { source: "api" },
  }) as unknown as ServiceContext

let platform: Platform | null = null
let dir = ""

async function openPlatform(env: Record<string, string> = {}): Promise<Platform> {
  dir = mkdtempSync(join(tmpdir(), "wa-agent-"))
  const created = await node({
    db: { url: `file:${join(dir, "test.db")}` },
    storage: { kind: "local", dir: join(dir, "media") },
    images: false,
    mail: false,
    env,
  }).create()
  await migrate(created.db)
  platform = created
  return created
}

afterEach(async () => {
  await platform?.dispose?.()
  platform = null
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = ""
})

const caps = ["ai:build", "settings:manage", "content:create"]

describe("AI agent loop", () => {
  it("runs definitions.draft through the fake transport and opens a pending changeset", async () => {
    const db = await openPlatform()
    const requests: { system: string; tools: { name: string }[] }[] = []
    let call = 0
    const transport = async (
      _ctx: ServiceContext,
      request: Parameters<typeof completeAgentTurn>[1],
    ) => {
      requests.push({ system: request.system, tools: request.tools })
      call += 1
      if (call === 1) {
        return {
          message: "",
          model: "fake-model",
          toolCalls: [{ id: "c1", name: "definitions.draft", arguments: contactForm }],
        }
      }
      return {
        message: "Proposed the Contact Form definition; approve it in Settings > Inbox.",
        model: "fake-model",
        toolCalls: [],
      }
    }
    const result = await agentChatWithTransport(
      context(db, caps),
      { messages: [{ role: "user", content: "make me a contact form" }] },
      transport,
    )
    expect(result).toMatchObject({
      model: "fake-model",
      toolCalls: [{ name: "definitions.draft", ok: true }],
      changesets: [{ kind: "definition", target: "contact-form", status: "pending" }],
    })
    expect(result.message).toContain("Settings > Inbox")
    expect(requests[0]?.system).toContain("contact-form")
    expect(requests[0]?.system).toContain("Settings > Inbox")
    expect(requests[0]?.system).toContain(
      "If any tool call failed, do not say it succeeded; say what failed in one sentence and retry with fixed arguments.",
    )
    expect(requests[0]?.system).toContain(
      "If the request is vague (no page selected and it is unclear which form or what change), ask one short question instead of creating anything.",
    )
    expect(requests[0]?.system).toContain(
      "When a page is selected, never create a new page or a new definition id; edit the selected page and its existing definitions.",
    )
    expect(requests[0]?.tools.map((tool) => tool.name).sort()).toEqual([
      "changesets.list",
      "content.create",
      "definitions.draft",
      "providers.describe",
      "providers.list",
    ])
    const rows = await db.db.client.select().from(changesets)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: "definition", target: "contact-form", status: "pending" })
  })

  it("drafts a member definition and creates a draft page with auth and form blocks", async () => {
    const db = await openPlatform()
    await ensureCoreContent(db.db)
    const appointmentForm = {
      id: "appointment-request",
      name: "Appointment Request",
      version: 1,
      collections: {
        requests: {
          fields: [
            { name: "name", type: "text", required: true },
            { name: "email", type: "email", required: true },
            { name: "message", type: "textarea", required: true },
          ],
        },
      },
      actions: {
        submit: {
          access: "member",
          steps: [
            { validate: "requests" },
            { insert: "requests", data: "$.input" },
            {
              call: "email.send",
              input: { subject: "New request from {{user.name}}", text: "{{input.message}}" },
            },
            { respond: { ok: true } },
          ],
        },
      },
    }
    const pageBody = [
      ':::wa{type="core/auth" mode="register"}',
      ":::",
      "",
      ':::wa{type="core/auth" mode="login"}',
      ":::",
      "",
      ':::wa{type="core/form" definition="appointment-request" action="submit"}',
      ":::",
    ].join("\n")
    let call = 0
    const transport = async (
      _ctx: ServiceContext,
      request: Parameters<typeof completeAgentTurn>[1],
    ) => {
      call += 1
      if (call === 1) {
        expect(request.system).toContain("access")
        expect(request.system).toContain("core/form")
        expect(request.system).toContain("core/auth")
        expect(request.system).toContain("Anyone can register")
        expect(request.system).toContain("ALWAYS call content.create yourself")
        expect(request.system).toContain('`collection: "pages"`')
        expect(request.system).toContain("Never paste")
        expect(request.system).toContain('"name":"content.create"')
        expect(request.system).toContain("ASCII lowercase English")
        return {
          message: "",
          model: "fake-model",
          toolCalls: [
            { id: "c1", name: "definitions.draft", arguments: appointmentForm },
            {
              id: "c2",
              name: "content.create",
              arguments: {
                collection: "pages",
                title: "Appointments",
                status: "draft",
                contentFormat: "markdown",
                content: pageBody,
              },
            },
          ],
        }
      }
      return {
        message:
          "Approve the definition in Settings > Inbox, enable Anyone can register in Settings > General, then publish the draft page.",
        model: "fake-model",
        toolCalls: [],
      }
    }
    const result = await agentChatWithTransport(
      context(db, caps),
      { messages: [{ role: "user", content: "I'm a psychologist; clients register and book" }] },
      transport,
    )
    expect(result.toolCalls).toEqual([
      { name: "definitions.draft", ok: true },
      { name: "content.create", ok: true },
    ])
    expect(result.changesets).toEqual([
      {
        id: expect.any(String),
        kind: "definition",
        target: "appointment-request",
        status: "pending",
      },
    ])
    expect(result.entries).toEqual([
      {
        id: expect.any(String),
        title: "Appointments",
        status: "draft",
        collection: "pages",
        slug: "appointments",
      },
    ])
    const rows = await db.db.client.select().from(entries)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      collection: "pages",
      status: "draft",
      contentFormat: "markdown",
    })
    expect(rows[0]?.content).toContain('type="core/form"')
    expect(rows[0]?.content).toContain('definition="appointment-request"')
    expect(rows[0]?.content).toContain('type="core/auth"')
  })

  it("forces content.create to draft even when the model asks for published", async () => {
    const db = await openPlatform()
    await ensureCoreContent(db.db)
    let call = 0
    const transport = async () => {
      call += 1
      if (call === 1) {
        return {
          message: "",
          model: "fake-model",
          toolCalls: [
            {
              id: "c1",
              name: "content.create",
              arguments: {
                collection: "pages",
                title: "Live now",
                status: "published",
                contentFormat: "markdown",
                content: "hello",
              },
            },
          ],
        }
      }
      return { message: "done", model: "fake-model", toolCalls: [] }
    }
    const result = await agentChatWithTransport(
      context(db, caps),
      { messages: [{ role: "user", content: "publish a page" }] },
      transport,
    )
    expect(result.toolCalls).toEqual([{ name: "content.create", ok: true }])
    const rows = await db.db.client.select().from(entries)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ collection: "pages", status: "draft", title: "Live now" })
  })

  it("returns validation field paths when definitions.draft receives an invalid definition", async () => {
    const db = await openPlatform()
    const invalid = {
      ...contactForm,
      actions: {
        submit: {
          ...contactForm.actions.submit,
          steps: contactForm.actions.submit.steps.map((step, index) =>
            index === 2
              ? { call: "email.send", input: { to: "{{input.email}}", subject: "Hi", text: "Hi" } }
              : step,
          ),
        },
      },
    }
    let call = 0
    const transport = async () => {
      call += 1
      if (call === 1) {
        return {
          message: "",
          model: "fake-model",
          toolCalls: [{ id: "c1", name: "definitions.draft", arguments: invalid }],
        }
      }
      return { message: "fixing", model: "fake-model", toolCalls: [] }
    }
    const result = await agentChatWithTransport(
      context(db, caps),
      { messages: [{ role: "user", content: "make a contact form" }] },
      transport,
    )
    expect(result.toolCalls).toEqual([
      {
        name: "definitions.draft",
        ok: false,
        error: expect.stringContaining("actions.submit.steps.2.input.to"),
      },
    ])
    expect(result.changesets).toEqual([])
  })

  it("returns a tool error for a non-allowlisted tool and merges nothing", async () => {
    const db = await openPlatform()
    let call = 0
    const transport = async () => {
      call += 1
      if (call === 1) {
        return {
          message: "",
          model: "fake-model",
          toolCalls: [{ id: "c1", name: "changesets.merge", arguments: { id: "x" } }],
        }
      }
      return { message: "I cannot merge changesets.", model: "fake-model", toolCalls: [] }
    }
    const result = await agentChatWithTransport(
      context(db, caps),
      { messages: [{ role: "user", content: "merge it" }] },
      transport,
    )
    expect(result.toolCalls).toEqual([
      { name: "changesets.merge", ok: false, error: expect.stringContaining("not available") },
    ])
    expect(result.changesets).toEqual([])
    expect(await db.db.client.select().from(changesets)).toEqual([])
  })

  it("rejects content.update on published entries and forces draft status", async () => {
    const db = await openPlatform()
    await ensureCoreContent(db.db)
    const editCaps = [
      "ai:build",
      "settings:manage",
      "content:read",
      "content:read_drafts",
      "content:create",
      "content:edit_own",
      "content:edit_published",
    ]
    const ctx = context(db, editCaps)
    const live = await createEntry(ctx, {
      collection: "pages",
      title: "Live",
      status: "draft",
      contentFormat: "markdown",
      content: "live body",
    })
    await db.db.client.update(entries).set({ status: "published" }).where(eq(entries.id, live.id))
    const draft = await createEntry(ctx, {
      collection: "pages",
      title: "Draft",
      status: "draft",
      contentFormat: "markdown",
      content: "draft body",
    })
    let call = 0
    const transport = async () => {
      call += 1
      if (call === 1) {
        return {
          message: "",
          model: "fake-model",
          toolCalls: [
            {
              id: "c1",
              name: "content.update",
              arguments: { id: live.id, patch: { title: "Changed", status: "published" } },
            },
            {
              id: "c2",
              name: "content.update",
              arguments: { id: draft.id, patch: { title: "Updated", status: "published" } },
            },
          ],
        }
      }
      return { message: "done", model: "fake-model", toolCalls: [] }
    }
    const result = await agentChatWithTransport(
      ctx,
      { messages: [{ role: "user", content: "edit pages" }] },
      transport,
    )
    expect(result.toolCalls).toEqual([
      {
        name: "content.update",
        ok: false,
        error: "Published pages are not edited by the AI; unpublish it or edit it in the editor.",
      },
      { name: "content.update", ok: true },
    ])
    const [savedLive] = await db.db.client.select().from(entries).where(eq(entries.id, live.id))
    expect(savedLive).toMatchObject({ title: "Live", status: "published" })
    const [savedDraft] = await db.db.client.select().from(entries).where(eq(entries.id, draft.id))
    expect(savedDraft).toMatchObject({ title: "Updated", status: "draft" })
    expect(result.entries).toEqual([
      { id: draft.id, title: "Updated", status: "draft", collection: "pages", slug: "draft" },
    ])
  })

  it("adds selected page context to the system prompt and truncates content", async () => {
    const db = await openPlatform()
    await ensureCoreContent(db.db)
    const editCaps = [
      "ai:build",
      "settings:manage",
      "content:read",
      "content:read_drafts",
      "content:create",
      "content:edit_own",
    ]
    const ctx = context(db, editCaps)
    const body = [
      "Book an appointment below.",
      "",
      ':::wa{type="core/form" definition="appointment-request" action="submit"}',
      ":::",
      "",
      "x".repeat(5000),
      "END_MARKER",
    ].join("\n")
    const now = nowIso()
    const baseBody = {
      id: "appointment-request",
      name: "Appointment Request",
      version: 1,
      collections: {
        requests: { fields: [{ name: "name", type: "text", required: true }] },
      },
      actions: { submit: { public: true, steps: [{ respond: { ok: true } }] } },
    }
    const latestBody = {
      ...baseBody,
      version: 2,
      name: "Appointment Request v2",
      collections: {
        requests: {
          fields: [
            { name: "name", type: "text", required: true },
            { name: "phone", type: "tel" },
          ],
        },
      },
    }
    await db.db.client.insert(definitions).values([
      {
        id: ulid(),
        pluginId: "appointment-request",
        version: 1,
        status: "active",
        source: "user",
        createdAt: now,
        body: baseBody,
      },
      {
        id: ulid(),
        pluginId: "appointment-request",
        version: 2,
        status: "draft",
        source: "ai",
        createdAt: now,
        body: latestBody,
      },
    ])
    const page = await createEntry(ctx, {
      collection: "pages",
      title: "Appointments",
      slug: "appointments",
      status: "draft",
      contentFormat: "markdown",
      content: body,
    })
    let system = ""
    const transport = async (_ctx: ServiceContext, request: { system: string }) => {
      system = request.system
      return { message: "ok", model: "fake-model", toolCalls: [] }
    }
    await agentChatWithTransport(
      ctx,
      { messages: [{ role: "user", content: "edit this page" }], pageId: page.id },
      transport,
    )
    expect(system).toContain(
      "The user selected this page; edit it with content.update (id given) and change its form with definitions.draft using the same definition id and version+1.",
    )
    expect(system).toContain("Appointments")
    expect(system).toContain("appointments")
    expect(system).toContain("contentFormat: markdown")
    expect(system).toContain("appointment-request")
    expect(system).not.toContain("END_MARKER")
    expect(system).toContain(
      "To change a form, call definitions.draft with the full current definition below, version set to next version, and only the requested changes.",
    )
    expect(system).toContain("next version: 3")
    expect(system).toContain(JSON.stringify(latestBody))
  })

  it("normalizes string booleans in definition fields", async () => {
    const db = await openPlatform()
    let call = 0
    const transport = async () => {
      if (call === 0) {
        call += 1
        return {
          message: "",
          model: "fake-model",
          toolCalls: [
            {
              id: "c1",
              name: "definitions.draft",
              arguments: {
                id: "bool-test",
                name: "Bool Test",
                version: 1,
                collections: {
                  entries: {
                    fields: [
                      {
                        name: "name",
                        type: "text",
                        required: "true",
                        hidden: "false",
                        maxLength: "100",
                      },
                    ],
                  },
                },
                actions: { submit: { public: "true", steps: [{ respond: { ok: true } }] } },
              },
            },
          ],
        }
      }
      return { message: "done", model: "fake-model", toolCalls: [] }
    }
    const result = await agentChatWithTransport(
      context(db, caps),
      { messages: [{ role: "user", content: "make a bool form" }] },
      transport,
    )
    expect(result.toolCalls).toEqual([{ name: "definitions.draft", ok: true }])
    const [row] = await db.db.client
      .select()
      .from(definitions)
      .where(eq(definitions.pluginId, "bool-test"))
    const stored = row?.body as unknown as {
      collections: { entries: { fields: { required: unknown; hidden: unknown }[] } }
      actions: { submit: { public: unknown } }
    }
    expect(stored.collections.entries.fields[0]).toMatchObject({ required: true, hidden: false })
    expect(stored.actions.submit.public).toBe(true)
  })

  it("normalizes numeric strings in definition field constraints", async () => {
    const db = await openPlatform()
    let call = 0
    const transport = async () => {
      if (call === 0) {
        call += 1
        return {
          message: "",
          model: "fake-model",
          toolCalls: [
            {
              id: "c1",
              name: "definitions.draft",
              arguments: {
                id: "number-test",
                name: "Number Test",
                version: 1,
                collections: {
                  entries: {
                    fields: [
                      {
                        name: "name",
                        type: "text",
                        minLength: "3",
                        maxLength: "120",
                        min: "0",
                        max: "100",
                      },
                    ],
                  },
                },
                actions: { submit: { public: true, steps: [{ respond: { ok: true } }] } },
              },
            },
          ],
        }
      }
      return { message: "done", model: "fake-model", toolCalls: [] }
    }
    const result = await agentChatWithTransport(
      context(db, caps),
      { messages: [{ role: "user", content: "make a number form" }] },
      transport,
    )
    expect(result.toolCalls).toEqual([{ name: "definitions.draft", ok: true }])
    const [row] = await db.db.client
      .select()
      .from(definitions)
      .where(eq(definitions.pluginId, "number-test"))
    const stored = row?.body as unknown as {
      collections: { entries: { fields: Record<string, unknown>[] } }
    }
    expect(stored.collections.entries.fields[0]).toMatchObject({
      minLength: 3,
      maxLength: 120,
      min: 0,
      max: 100,
    })
  })

  it("fills missing version and name from existing definitions or a new id", async () => {
    const db = await openPlatform()
    const now = nowIso()
    const existingBody = {
      id: "appointment-request",
      name: "Appointment Request",
      version: 1,
      collections: { requests: { fields: [{ name: "name", type: "text" }] } },
      actions: { submit: { public: true, steps: [{ respond: { ok: true } }] } },
    }
    await db.db.client.insert(definitions).values({
      id: ulid(),
      pluginId: "appointment-request",
      version: 1,
      status: "active",
      source: "user",
      createdAt: now,
      body: existingBody,
    })
    let call = 0
    const transport = async () => {
      if (call === 0) {
        call += 1
        return {
          message: "",
          model: "fake-model",
          toolCalls: [
            {
              id: "c1",
              name: "definitions.draft",
              arguments: {
                id: "appointment-request",
                collections: { requests: { fields: [{ name: "name", type: "text" }] } },
                actions: { submit: { public: true, steps: [{ respond: { ok: true } }] } },
              },
            },
            {
              id: "c2",
              name: "definitions.draft",
              arguments: {
                id: "randevu-talep",
                collections: { requests: { fields: [{ name: "name", type: "text" }] } },
                actions: { submit: { public: true, steps: [{ respond: { ok: true } }] } },
              },
            },
          ],
        }
      }
      return { message: "done", model: "fake-model", toolCalls: [] }
    }
    const result = await agentChatWithTransport(
      context(db, caps),
      { messages: [{ role: "user", content: "edit the form" }] },
      transport,
    )
    expect(result.toolCalls).toEqual([
      { name: "definitions.draft", ok: true },
      { name: "definitions.draft", ok: true },
    ])
    const existingRows = await db.db.client
      .select()
      .from(definitions)
      .where(eq(definitions.pluginId, "appointment-request"))
    expect(existingRows).toHaveLength(2)
    expect(
      existingRows.some((row) => row.version === 2 && row.body.name === "Appointment Request"),
    ).toBe(true)
    const [newRow] = await db.db.client
      .select()
      .from(definitions)
      .where(eq(definitions.pluginId, "randevu-talep"))
    expect(newRow).toMatchObject({ version: 1, body: { name: "Randevu talep", version: 1 } })
  })

  it("stops after the round limit with a clear message", async () => {
    const db = await openPlatform()
    const transport = vi.fn(async () => ({
      message: "",
      model: "fake-model",
      toolCalls: [{ id: "c1", name: "definitions.draft", arguments: contactForm }],
    }))
    const result = await agentChatWithTransport(
      context(db, caps),
      { messages: [{ role: "user", content: "loop" }] },
      transport,
    )
    expect(transport).toHaveBeenCalledTimes(MAX_AGENT_ROUNDS)
    expect(result.message).toContain(`Stopped after ${MAX_AGENT_ROUNDS} rounds`)
    expect(result.toolCalls).toHaveLength(MAX_AGENT_ROUNDS)
  })

  it("stops before exceeding the total tool call limit", async () => {
    const db = await openPlatform()
    const transport = vi.fn(async () => ({
      message: "Hold on",
      model: "fake-model",
      toolCalls: Array.from({ length: 11 }, (_, index) => ({
        id: `c${index}`,
        name: "changesets.list",
        arguments: {},
      })),
    }))
    const result = await agentChatWithTransport(
      context(db, caps),
      { messages: [{ role: "user", content: "many" }] },
      transport,
    )
    expect(result.message).toContain("more than 10 tool calls")
    expect(result.toolCalls).toEqual([])
  })
})

describe("agent transport parsing and Workers AI binding", () => {
  it("parses OpenAI and Workers AI tool-call shapes", () => {
    const openAi = parseAgentReply(
      {
        model: "gpt",
        choices: [
          {
            message: {
              content: "",
              tool_calls: [
                {
                  id: "call_1",
                  type: "function",
                  function: { name: "definitions.draft", arguments: JSON.stringify(contactForm) },
                },
              ],
            },
          },
        ],
      },
      "fallback",
    )
    expect(openAi).toMatchObject({
      model: "gpt",
      toolCalls: [{ id: "call_1", name: "definitions.draft", arguments: contactForm }],
    })
    const workers = parseAgentReply(
      { response: "Doing it", tool_calls: [{ name: "changesets.list", arguments: { page: 1 } }] },
      "fallback",
    )
    expect(workers).toMatchObject({
      model: "fallback",
      message: "Doing it",
      toolCalls: [{ id: "call_1", name: "changesets.list", arguments: { page: 1 } }],
    })
    expect(parseAgentReply("not json", "m")).toBeNull()
  })

  it("turns a text-form tool call JSON into a tool call and ignores unknown or truncated JSON", () => {
    const draft = { name: "definitions.draft", parameters: { slug: "booking-request" } }
    const parsed = parseAgentReply({ response: JSON.stringify(draft) }, "fallback", [
      "definitions.draft",
    ])
    expect(parsed).toMatchObject({
      message: "",
      toolCalls: [{ id: "call_1", name: "definitions.draft", arguments: draft.parameters }],
    })
    const unknown = parseAgentReply(
      { response: '{"name":"changesets.merge","parameters":{"id":"x"}}' },
      "fallback",
      ["definitions.draft"],
    )
    expect(unknown).toMatchObject({
      message: '{"name":"changesets.merge","parameters":{"id":"x"}}',
      toolCalls: [],
    })
    const truncated = '{"name":"definitions.draft","parameters":{"slug":"book'
    expect(
      parseAgentReply({ response: truncated }, "fallback", ["definitions.draft"]),
    ).toMatchObject({ message: truncated, toolCalls: [] })
  })

  it("uses the platform Workers AI binding when no API key is configured", async () => {
    const db = await openPlatform()
    const run = vi.fn(async () => ({
      response: "Hi",
      tool_calls: [{ name: "changesets.list", arguments: {} }],
    }))
    const ctx = context({ ...db, ai: { run } } as Platform, caps)
    const turn = await completeAgentTurn(ctx, {
      system: "System",
      messages: [{ role: "user", content: "Hi" }],
      tools: [{ name: "changesets.list", description: "List", parameters: { type: "object" } }],
    })
    expect(turn).toMatchObject({
      model: WORKERS_AI_MODEL,
      message: "Hi",
      toolCalls: [{ name: "changesets.list", arguments: {} }],
    })
    const [model, input] = run.mock.calls[0] as unknown as [string, Record<string, unknown>]
    expect(model).toBe(WORKERS_AI_MODEL)
    expect(input.messages).toEqual([
      { role: "system", content: "System" },
      { role: "user", content: "Hi" },
    ])
    expect(input.max_tokens).toBe(4096)
    expect(input.tools).toEqual([
      {
        type: "function",
        function: { name: "changesets.list", description: "List", parameters: { type: "object" } },
      },
    ])
  })

  it("rejects content.create and content.update when a form definition is missing", async () => {
    const db = await openPlatform()
    await ensureCoreContent(db.db)
    const editCaps = [
      "ai:build",
      "settings:manage",
      "content:read",
      "content:read_drafts",
      "content:create",
      "content:edit_own",
    ]
    const ctx = context(db, editCaps)
    const draft = await createEntry(ctx, {
      collection: "pages",
      title: "Draft",
      status: "draft",
      contentFormat: "markdown",
      content: "draft body",
    })
    const pageBody = ':::wa{type="core/form" definition="randevu-formu" action="submit"}\n:::'
    let call = 0
    const transport = async () => {
      call += 1
      if (call === 1) {
        return {
          message: "",
          model: "fake-model",
          toolCalls: [
            {
              id: "c1",
              name: "content.create",
              arguments: {
                collection: "pages",
                title: "Appointments",
                status: "draft",
                contentFormat: "markdown",
                content: pageBody,
              },
            },
            {
              id: "c2",
              name: "content.update",
              arguments: { id: draft.id, patch: { content: pageBody } },
            },
          ],
        }
      }
      return { message: "done", model: "fake-model", toolCalls: [] }
    }
    const result = await agentChatWithTransport(
      ctx,
      { messages: [{ role: "user", content: "make a booking page" }] },
      transport,
    )
    expect(result.toolCalls).toEqual([
      {
        name: "content.create",
        ok: false,
        error:
          'Form "randevu-formu" does not exist yet; create it with definitions.draft first (it may have failed).',
      },
      {
        name: "content.update",
        ok: false,
        error:
          'Form "randevu-formu" does not exist yet; create it with definitions.draft first (it may have failed).',
      },
    ])
    const rows = await db.db.client.select().from(entries).where(eq(entries.collection, "pages"))
    expect(rows).toHaveLength(1)
    expect(rows[0]?.content).toBe("draft body")
  })

  it("allows content.create and content.update for a drafted form definition", async () => {
    const db = await openPlatform()
    await ensureCoreContent(db.db)
    const editCaps = [
      "ai:build",
      "settings:manage",
      "content:read",
      "content:read_drafts",
      "content:create",
      "content:edit_own",
    ]
    const ctx = context(db, editCaps)
    const draft = await createEntry(ctx, {
      collection: "pages",
      title: "Draft",
      status: "draft",
      contentFormat: "markdown",
      content: "draft body",
    })
    const pageBody = ':::wa{type="core/form" definition="randevu-formu" action="submit"}\n:::'
    let call = 0
    const transport = async () => {
      call += 1
      if (call === 1) {
        return {
          message: "",
          model: "fake-model",
          toolCalls: [
            {
              id: "c1",
              name: "definitions.draft",
              arguments: { ...contactForm, id: "randevu-formu", name: "Randevu Formu" },
            },
            {
              id: "c2",
              name: "content.create",
              arguments: {
                collection: "pages",
                title: "Appointments",
                status: "draft",
                contentFormat: "markdown",
                content: pageBody,
              },
            },
            {
              id: "c3",
              name: "content.update",
              arguments: { id: draft.id, patch: { content: pageBody } },
            },
          ],
        }
      }
      return { message: "done", model: "fake-model", toolCalls: [] }
    }
    const result = await agentChatWithTransport(
      ctx,
      { messages: [{ role: "user", content: "make a booking page" }] },
      transport,
    )
    expect(result.toolCalls).toEqual([
      { name: "definitions.draft", ok: true },
      { name: "content.create", ok: true },
      { name: "content.update", ok: true },
    ])
  })

  it("sends x-opencode-session and round-trips reasoning_content into the next request", async () => {
    const db = await openPlatform({
      WA_AI_PROVIDER: "opencode-go",
      WA_AI_BASE_URL: "https://opencode.ai/inference/go/openai/v1",
      WA_AI_MODEL: "deepseek-v4.1-flash",
      WA_AI_OPENCODE_GO_KEY: "go-key",
    })
    const headers: Record<string, string>[] = []
    const bodies: Record<string, unknown>[] = []
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      headers.push(init?.headers as Record<string, string>)
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      if (bodies.length === 1) {
        return new Response(
          JSON.stringify({
            model: "deepseek-v4.1-flash",
            choices: [
              {
                message: {
                  content: null,
                  reasoning_content: "need to list providers",
                  tool_calls: [
                    {
                      id: "call_1",
                      type: "function",
                      function: { name: "providers.list", arguments: "{}" },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: "Done" } }] }), {
        status: 200,
      })
    })
    vi.stubGlobal("fetch", fetchMock)
    try {
      const result = await agentChatWithTransport(
        context(db, caps),
        { messages: [{ role: "user", content: "list providers" }], conversationId: "conv-1" },
        completeAgentTurn,
      )
      expect(result.message).toBe("Done")
      expect(headers[0]?.authorization).toBe("Bearer go-key")
      expect(headers[0]?.["x-opencode-session"]).toBe("conv-1")
      expect(headers[1]?.["x-opencode-session"]).toBe("conv-1")
      const messages = bodies[1]?.messages as { role: string; reasoning_content?: string }[]
      const assistant = messages.find((message) => message.role === "assistant")
      expect(assistant?.reasoning_content).toBe("need to list providers")
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("parses JSON-string collections, actions and wrapped body in definitions.draft", async () => {
    const db = await openPlatform()
    let call = 0
    const transport = async () => {
      call += 1
      if (call === 1) {
        return {
          message: "",
          model: "fake-model",
          toolCalls: [
            {
              id: "c1",
              name: "definitions.draft",
              arguments: {
                id: "json-strings",
                name: "JSON Strings",
                version: 1,
                collections: JSON.stringify(contactForm.collections),
                actions: JSON.stringify(contactForm.actions),
              },
            },
            {
              id: "c2",
              name: "definitions.draft",
              arguments: {
                body: JSON.stringify({
                  id: "wrapped-json",
                  name: "Wrapped JSON",
                  version: 1,
                  collections: contactForm.collections,
                  actions: contactForm.actions,
                }),
              },
            },
          ],
        }
      }
      return { message: "done", model: "fake-model", toolCalls: [] }
    }
    const result = await agentChatWithTransport(
      context(db, caps),
      { messages: [{ role: "user", content: "make json forms" }] },
      transport,
    )
    expect(result.toolCalls).toEqual([
      { name: "definitions.draft", ok: true },
      { name: "definitions.draft", ok: true },
    ])
    const rows = await db.db.client.select().from(definitions)
    const direct = rows.find((row) => row.pluginId === "json-strings")
    expect(direct?.body).toMatchObject({
      collections: contactForm.collections,
      actions: contactForm.actions,
    })
    const wrapped = rows.find((row) => row.pluginId === "wrapped-json")
    expect(wrapped?.body).toMatchObject({
      collections: contactForm.collections,
      actions: contactForm.actions,
    })
  })

  it("leaves invalid JSON strings untouched so validation rejects them", async () => {
    const db = await openPlatform()
    let call = 0
    const transport = async () => {
      call += 1
      if (call === 1) {
        return {
          message: "",
          model: "fake-model",
          toolCalls: [
            {
              id: "c1",
              name: "definitions.draft",
              arguments: {
                id: "bad-json",
                name: "Bad JSON",
                version: 1,
                collections: "{not json",
                actions: {},
              },
            },
          ],
        }
      }
      return { message: "done", model: "fake-model", toolCalls: [] }
    }
    const result = await agentChatWithTransport(
      context(db, caps),
      { messages: [{ role: "user", content: "make a bad form" }] },
      transport,
    )
    expect(result.toolCalls).toEqual([
      { name: "definitions.draft", ok: false, error: expect.any(String) },
    ])
    expect(await db.db.client.select().from(definitions)).toEqual([])
  })

  it("honors WA_AI_PROVIDER=workers-ai and WA_AI_MODEL, and needs a binding or key", async () => {
    const db = await openPlatform({ WA_AI_PROVIDER: "workers-ai", WA_AI_MODEL: "custom-model" })
    await expect(
      completeAgentTurn(context(db, caps), {
        system: "S",
        messages: [{ role: "user", content: "Hi" }],
        tools: [],
      }),
    ).rejects.toMatchObject({ status: 503, code: "AI_NOT_CONFIGURED" })
    const run = vi.fn(async () => ({ response: "ok" }))
    const ctx = context({ ...db, ai: { run } } as Platform, caps)
    await completeAgentTurn(ctx, {
      system: "S",
      messages: [{ role: "user", content: "Hi" }],
      tools: [],
    })
    expect((run.mock.calls[0] as unknown as [string])[0]).toBe("custom-model")
  })
})
