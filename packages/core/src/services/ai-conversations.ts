// AI agent conversation history stored in ai_conversations and ai_messages.
import { aiConversations, aiMessages, changesets, entries, nowIso, ulid } from "@wa/db"
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm"
import { z } from "zod"
import type { AgentChangesetRef, AgentEntryRef, AgentToolResult } from "./ai-agent.ts"
import { notFound, parseInput, requireCan, type ServiceContext } from "./context.ts"

export interface AgentTurnReply {
  message: string
  toolCalls: AgentToolResult[]
  changesets: AgentChangesetRef[]
  entries: AgentEntryRef[]
}

export interface SaveAgentTurnInput {
  conversationId?: string
  userText: string
  reply: AgentTurnReply
}

export interface AgentConversationSummary {
  id: string
  title: string
  updatedAt: string
}

export interface AgentConversationMessage {
  role: string
  text: string
  toolCalls?: AgentToolResult[]
  changesets?: AgentChangesetRef[]
  entries?: AgentEntryRef[]
  createdAt: string
}

export interface AgentConversationDetail {
  id: string
  title: string
  messages: AgentConversationMessage[]
}

const saveTurnSchema = z.object({
  conversationId: z.string().min(1).max(64).optional(),
  userText: z.string().trim().min(1).max(8000),
})

const MAX_TITLE_CHARS = 80

function contentRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

/** Verifies the conversation exists and belongs to the caller; foreign ids are 404. */
export async function assertOwnConversation(ctx: ServiceContext, id: string): Promise<void> {
  const user = requireCan(ctx, "ai:build")
  const [conversation] = await ctx.platform.db.client
    .select()
    .from(aiConversations)
    .where(and(eq(aiConversations.id, id), eq(aiConversations.userId, user.id)))
  if (!conversation) throw notFound("Conversation")
}

/** Appends a user message and the assistant reply, creating the conversation when absent. */
export async function saveAgentTurn(
  ctx: ServiceContext,
  input: SaveAgentTurnInput,
): Promise<string> {
  const user = requireCan(ctx, "ai:build")
  const data = parseInput(saveTurnSchema, {
    ...(input.conversationId ? { conversationId: input.conversationId } : {}),
    userText: input.userText,
  })
  const db = ctx.platform.db.client
  const now = nowIso()
  let conversationId = data.conversationId
  if (conversationId) {
    await assertOwnConversation(ctx, conversationId)
    await db
      .update(aiConversations)
      .set({ updatedAt: now })
      .where(eq(aiConversations.id, conversationId))
  } else {
    conversationId = ulid()
    await db.insert(aiConversations).values({
      id: conversationId,
      title: data.userText.slice(0, MAX_TITLE_CHARS),
      userId: user.id,
      createdAt: now,
      updatedAt: now,
    })
  }
  await db.insert(aiMessages).values([
    {
      id: ulid(),
      conversationId,
      role: "user",
      content: { text: data.userText },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: ulid(),
      conversationId,
      role: "assistant",
      content: {
        text: input.reply.message,
        toolCalls: input.reply.toolCalls,
        changesets: input.reply.changesets,
        entries: input.reply.entries,
      },
      createdAt: now,
      updatedAt: now,
    },
  ])
  return conversationId
}

/** Lists the signed-in user's conversations, most recently updated first (max 30). */
export async function listAgentConversations(
  ctx: ServiceContext,
): Promise<AgentConversationSummary[]> {
  const user = requireCan(ctx, "ai:build")
  const rows = await ctx.platform.db.client
    .select({
      id: aiConversations.id,
      title: aiConversations.title,
      updatedAt: aiConversations.updatedAt,
    })
    .from(aiConversations)
    .where(eq(aiConversations.userId, user.id))
    .orderBy(desc(aiConversations.updatedAt), desc(aiConversations.id))
    .limit(30)
  return rows.map((row) => ({ id: row.id, title: row.title ?? "", updatedAt: row.updatedAt }))
}

/** Returns one conversation with its messages in creation order; foreign ids are 404. */
export async function getAgentConversation(
  ctx: ServiceContext,
  id: string,
): Promise<AgentConversationDetail> {
  const user = requireCan(ctx, "ai:build")
  const db = ctx.platform.db.client
  const [conversation] = await db
    .select()
    .from(aiConversations)
    .where(and(eq(aiConversations.id, id), eq(aiConversations.userId, user.id)))
  if (!conversation) throw notFound("Conversation")
  const rows = await db
    .select()
    .from(aiMessages)
    .where(eq(aiMessages.conversationId, id))
    .orderBy(asc(aiMessages.createdAt), asc(sql`rowid`))
  const records = rows.map((row) => ({ row, content: contentRecord(row.content) }))
  const changesetIds = new Set<string>()
  const entryIds = new Set<string>()
  const collectIds = (value: unknown, target: Set<string>) => {
    if (!Array.isArray(value)) return
    for (const item of value) {
      if (!item || typeof item !== "object") continue
      const id = (item as Record<string, unknown>).id
      if (typeof id === "string" && id) target.add(id)
    }
  }
  for (const { content } of records) {
    collectIds(content.changesets, changesetIds)
    collectIds(content.entries, entryIds)
  }
  const liveChangesets = new Map<string, string>()
  if (changesetIds.size > 0) {
    const found = await db
      .select({ id: changesets.id, status: changesets.status })
      .from(changesets)
      .where(inArray(changesets.id, [...changesetIds]))
    for (const row of found) liveChangesets.set(row.id, row.status)
  }
  const liveEntries = new Map<string, { status: string; title: string; slug: string }>()
  if (entryIds.size > 0) {
    const found = await db
      .select({
        id: entries.id,
        status: entries.status,
        title: entries.title,
        slug: entries.slug,
        deletedAt: entries.deletedAt,
      })
      .from(entries)
      .where(inArray(entries.id, [...entryIds]))
    for (const row of found) {
      liveEntries.set(row.id, {
        status: row.deletedAt ? "deleted" : row.status,
        title: row.title ?? "",
        slug: row.slug,
      })
    }
  }
  const refreshChangesets = (value: unknown[]): AgentChangesetRef[] =>
    value.flatMap((item) => {
      if (!item || typeof item !== "object") return []
      const record = item as Record<string, unknown>
      const { id, kind, target, status } = record
      if (
        typeof id !== "string" ||
        typeof kind !== "string" ||
        typeof target !== "string" ||
        typeof status !== "string"
      )
        return []
      const live = liveChangesets.get(id)
      return [{ id, kind, target, status: live === undefined ? status : live }]
    })
  const refreshEntries = (value: unknown[]): AgentEntryRef[] =>
    value.flatMap((item) => {
      if (!item || typeof item !== "object") return []
      const record = item as Record<string, unknown>
      const id = typeof record.id === "string" ? record.id : undefined
      const live = id ? liveEntries.get(id) : undefined
      if (!id) return []
      if (!live) return [{ ...record, id, status: "deleted" } as AgentEntryRef]
      return [
        {
          ...record,
          id,
          status: live.status,
          title: live.title || (typeof record.title === "string" ? record.title : ""),
          slug: live.slug,
        } as AgentEntryRef,
      ]
    })
  const messages = records.map(({ row, content }) => {
    const message: AgentConversationMessage = {
      role: row.role,
      text: typeof content.text === "string" ? content.text : "",
      createdAt: row.createdAt,
    }
    if (Array.isArray(content.toolCalls)) message.toolCalls = content.toolCalls
    if (Array.isArray(content.changesets))
      message.changesets = refreshChangesets(content.changesets)
    if (Array.isArray(content.entries)) message.entries = refreshEntries(content.entries)
    return message
  })
  return { id: conversation.id, title: conversation.title ?? "", messages }
}
