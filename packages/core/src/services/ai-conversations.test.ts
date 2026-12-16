import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { changesets, ensureCoreContent, entries, migrate } from "@wa/db"
import type { Platform } from "@wa/platform"
import { node } from "@wa/platform/node"
import { eq } from "drizzle-orm"
import { afterEach, describe, expect, it } from "vitest"
import { HookEngine } from "../hooks/engine.ts"
import { getAgentConversation, listAgentConversations, saveAgentTurn } from "./ai-conversations.ts"
import type { ServiceContext } from "./context.ts"

const caps = ["ai:build"]

const context = (platform: Platform, userId = "u1"): ServiceContext =>
  ({
    platform,
    user: { id: userId, role: "administrator", capabilities: new Set(caps) },
    hooks: new HookEngine(),
    origin: { source: "api" },
  }) as unknown as ServiceContext

let platform: Platform | null = null
let dir = ""

async function openPlatform(): Promise<Platform> {
  dir = mkdtempSync(join(tmpdir(), "wa-conversations-"))
  const created = await node({
    db: { url: `file:${join(dir, "test.db")}` },
    storage: { kind: "local", dir: join(dir, "media") },
    images: false,
    mail: false,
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

const reply = (text: string) => ({
  message: text,
  toolCalls: [{ name: "content.create", ok: true }],
  changesets: [{ id: "cs1", kind: "definition", target: "contact-form", status: "pending" }],
  entries: [{ id: "e1", title: "Contact", status: "draft", collection: "pages" }],
})

describe("AI agent conversations", () => {
  it("saves a turn, lists the conversation and returns its messages in order", async () => {
    const db = await openPlatform()
    await ensureCoreContent(db.db)
    const now = new Date().toISOString()
    await db.db.client.insert(changesets).values({
      id: "cs1",
      kind: "definition",
      target: "contact-form",
      status: "pending",
      createdAt: now,
    })
    await db.db.client.insert(entries).values({
      id: "e1",
      collection: "pages",
      slug: "contact",
      status: "draft",
      title: "Contact",
      translationGroup: "tg1",
      createdAt: now,
      updatedAt: now,
    })
    const ctx = context(db)
    const id = await saveAgentTurn(ctx, {
      userText: "make me a contact form",
      reply: reply("Proposed a definition."),
    })
    expect(id).toEqual(expect.any(String))
    const listed = await listAgentConversations(ctx)
    expect(listed).toEqual([{ id, title: "make me a contact form", updatedAt: expect.any(String) }])
    const detail = await getAgentConversation(ctx, id)
    expect(detail).toMatchObject({
      id,
      title: "make me a contact form",
      messages: [
        { role: "user", text: "make me a contact form", createdAt: expect.any(String) },
        {
          role: "assistant",
          text: "Proposed a definition.",
          toolCalls: [{ name: "content.create", ok: true }],
          changesets: [
            { id: "cs1", kind: "definition", target: "contact-form", status: "pending" },
          ],
          entries: [{ id: "e1", title: "Contact", status: "draft", collection: "pages" }],
          createdAt: expect.any(String),
        },
      ],
    })
  })

  it("appends to an existing conversation when the id belongs to the same user", async () => {
    const db = await openPlatform()
    const ctx = context(db)
    const id = await saveAgentTurn(ctx, { userText: "first", reply: reply("one") })
    const same = await saveAgentTurn(ctx, {
      conversationId: id,
      userText: "second",
      reply: reply("two"),
    })
    expect(same).toBe(id)
    const detail = await getAgentConversation(ctx, id)
    expect(detail.messages.map((message) => message.text)).toEqual([
      "first",
      "one",
      "second",
      "two",
    ])
  })

  it("returns 404 for another user's conversation and hides it from their list", async () => {
    const db = await openPlatform()
    const id = await saveAgentTurn(context(db, "u1"), { userText: "mine", reply: reply("ok") })
    const other = context(db, "u2")
    expect(await listAgentConversations(other)).toEqual([])
    await expect(getAgentConversation(other, id)).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    })
    await expect(
      saveAgentTurn(other, { conversationId: id, userText: "hijack", reply: reply("no") }),
    ).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" })
  })

  it("refreshes changeset and entry status from the database", async () => {
    const db = await openPlatform()
    await ensureCoreContent(db.db)
    const ctx = context(db)
    const now = new Date().toISOString()
    await db.db.client.insert(changesets).values({
      id: "cs1",
      kind: "definition",
      target: "contact-form",
      status: "pending",
      createdAt: now,
    })
    await db.db.client.insert(entries).values({
      id: "e1",
      collection: "pages",
      slug: "contact",
      status: "draft",
      title: "Contact",
      translationGroup: "tg1",
      createdAt: now,
      updatedAt: now,
    })
    const id = await saveAgentTurn(ctx, {
      userText: "make me a contact form",
      reply: {
        ...reply("Proposed."),
        entries: [
          { id: "e1", title: "Contact", status: "draft", collection: "pages" },
          { id: "gone", title: "Gone", status: "draft", collection: "pages" },
        ],
      },
    })
    await expect(getAgentConversation(ctx, id)).resolves.toMatchObject({
      messages: [
        {},
        {
          changesets: [{ id: "cs1", status: "pending" }],
          entries: [
            { id: "e1", title: "Contact", status: "draft", slug: "contact" },
            { id: "gone", status: "deleted" },
          ],
        },
      ],
    })
    await db.db.client.update(changesets).set({ status: "merged" }).where(eq(changesets.id, "cs1"))
    await db.db.client
      .update(entries)
      .set({ status: "published", title: "Contact Us", slug: "contact-us" })
      .where(eq(entries.id, "e1"))
    const detail = await getAgentConversation(ctx, id)
    expect(detail.messages[1]).toMatchObject({
      changesets: [{ id: "cs1", status: "merged" }],
      entries: [
        { id: "e1", title: "Contact Us", status: "published", slug: "contact-us" },
        { id: "gone", status: "deleted" },
      ],
    })
    await db.db.client.update(entries).set({ deletedAt: now }).where(eq(entries.id, "e1"))
    const afterDelete = await getAgentConversation(ctx, id)
    expect(afterDelete.messages[1]).toMatchObject({
      entries: [
        { id: "e1", status: "deleted" },
        { id: "gone", status: "deleted" },
      ],
    })
  })

  it("truncates the title to the first 80 characters of the user message", async () => {
    const db = await openPlatform()
    const ctx = context(db)
    const long = "a".repeat(120)
    const id = await saveAgentTurn(ctx, { userText: long, reply: reply("ok") })
    const detail = await getAgentConversation(ctx, id)
    expect(detail.title).toHaveLength(80)
    expect(detail.title).toBe("a".repeat(80))
  })
})
