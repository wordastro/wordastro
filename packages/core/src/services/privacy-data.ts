// Built-in personal data exporters and erasers (docs/04 §7), registered through the hook engine
// so plugins add theirs to the same `privacy:exporters` / `privacy:erasers` hooks.
import { comments, entries, user, userMeta } from "@wa/db"
import type { Platform } from "@wa/platform"
import { and, asc, count, eq, isNull, or, type SQL } from "drizzle-orm"
import type { HookEngine } from "../hooks/engine.ts"
import type { HookEvents, PrivacyGroup } from "../hooks/types.ts"

export interface PrivacySubject {
  email: string
  userId: string | null
}

export interface EraseResult {
  removed: number
  retained: number
  messages: string[]
}

const CORE = { id: "core", capabilities: [] as string[] }
// The engine outlives one platform (tests, isolates), so built-ins find the platform by event.
const platforms = new WeakMap<object, Platform>()
const registered = new WeakSet<HookEngine>()

const db = (event: object) => {
  const platform = platforms.get(event)
  if (!platform) throw new Error("privacy event without a platform")
  return platform.db.client
}

function commentsOf(subject: PrivacySubject): SQL {
  const byEmail = eq(comments.authorEmail, subject.email)
  return subject.userId ? (or(byEmail, eq(comments.userId, subject.userId)) as SQL) : byEmail
}

async function exportProfile(event: HookEvents["privacy:exporters"]): Promise<void> {
  if (!event.userId) return
  const [row] = await db(event).select().from(user).where(eq(user.id, event.userId))
  if (!row) return
  const meta = await db(event).select().from(userMeta).where(eq(userMeta.userId, row.id))
  const { id, name, email, role, createdAt } = row
  const profile = { id, name, email, role, createdAt: String(createdAt) }
  event.groups.push({
    id: "profile",
    label: "Profile",
    items: [{ ...profile, ...Object.fromEntries(meta.map((item) => [item.key, item.value])) }],
  })
}

async function exportComments(event: HookEvents["privacy:exporters"]): Promise<void> {
  const rows = await db(event)
    .select({
      id: comments.id,
      entryId: comments.entryId,
      authorName: comments.authorName,
      authorEmail: comments.authorEmail,
      authorUrl: comments.authorUrl,
      content: comments.content,
      status: comments.status,
      createdAt: comments.createdAt,
    })
    .from(comments)
    .where(commentsOf(event))
    .orderBy(asc(comments.createdAt))
  if (rows.length > 0) event.groups.push({ id: "comments", label: "Comments", items: rows })
}

const authoredBy = (userId: string) => and(eq(entries.authorId, userId), isNull(entries.deletedAt))

async function exportEntries(event: HookEvents["privacy:exporters"]): Promise<void> {
  if (!event.userId) return
  const rows = await db(event)
    .select({
      id: entries.id,
      collection: entries.collection,
      title: entries.title,
      slug: entries.slug,
      status: entries.status,
      createdAt: entries.createdAt,
    })
    .from(entries)
    .where(authoredBy(event.userId))
    .orderBy(asc(entries.createdAt))
  if (rows.length > 0) event.groups.push({ id: "entries", label: "Entries", items: rows })
}

/** Comments keep their content; every field that names the author is cleared. */
async function eraseComments(event: HookEvents["privacy:erasers"]): Promise<void> {
  const where = commentsOf(event)
  const [found] = await db(event).select({ n: count() }).from(comments).where(where)
  if (!found?.n) return
  await db(event)
    .update(comments)
    .set({
      authorName: "Anonymous",
      authorEmail: null,
      authorUrl: null,
      authorIpHash: null,
      userAgent: null,
      userId: null,
    })
    .where(where)
  event.removed += found.n
}

async function keepEntries(event: HookEvents["privacy:erasers"]): Promise<void> {
  if (!event.userId) return
  const [found] = await db(event)
    .select({ n: count() })
    .from(entries)
    .where(authoredBy(event.userId))
  if (!found?.n) return
  event.retained += found.n
  event.messages.push("Entries written by this user were kept.")
}

/** Registers the core exporters and erasers once per engine, ahead of plugin handlers. */
export function registerPrivacyHooks(hooks: HookEngine): void {
  if (registered.has(hooks)) return
  registered.add(hooks)
  const first = <T>(handler: T) => ({ priority: 10, handler })
  hooks.register({ ...CORE, hooks: { "privacy:exporters": first(exportProfile) } })
  hooks.register({ ...CORE, hooks: { "privacy:exporters": first(exportComments) } })
  hooks.register({ ...CORE, hooks: { "privacy:exporters": first(exportEntries) } })
  hooks.register({ ...CORE, hooks: { "privacy:erasers": first(eraseComments) } })
  hooks.register({ ...CORE, hooks: { "privacy:erasers": first(keepEntries) } })
}

/** Runs every exporter; a failing exporter fails the whole export. */
export async function collectPersonalData(
  platform: Platform,
  hooks: HookEngine,
  subject: PrivacySubject,
): Promise<PrivacyGroup[]> {
  registerPrivacyHooks(hooks)
  const event = { ...subject, groups: [] as PrivacyGroup[] }
  platforms.set(event, platform)
  await hooks.run("privacy:exporters", event, { errorPolicy: "abort", redactErrors: true })
  return event.groups
}

export async function erasePersonalData(
  platform: Platform,
  hooks: HookEngine,
  subject: PrivacySubject,
): Promise<EraseResult> {
  registerPrivacyHooks(hooks)
  const event = { ...subject, removed: 0, retained: 0, messages: [] as string[] }
  platforms.set(event, platform)
  await hooks.run("privacy:erasers", event, { errorPolicy: "abort", redactErrors: true })
  return { removed: event.removed, retained: event.retained, messages: event.messages }
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)

/**
 * The export file: an HTML summary with the full data as embedded JSON.
 * shortcut: one HTML file instead of a ZIP (no zip writer installed); switch to ZIP with one.
 */
export function renderExport(email: string, groups: PrivacyGroup[], exportedAt: string): string {
  const data = JSON.stringify({ version: 1, email, exportedAt, groups }, null, 2)
  const sections = groups.map((group) => {
    const rows = group.items.map((item) => {
      const cells = Object.entries(item).map(
        ([key, value]) =>
          `<tr><th>${escapeHtml(key)}</th><td>${escapeHtml(typeof value === "string" ? value : (JSON.stringify(value) ?? ""))}</td></tr>`,
      )
      return `<table>${cells.join("")}</table>`
    })
    return `<h2>${escapeHtml(group.label)}</h2>${rows.join("")}`
  })
  return [
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Personal data export</title></head><body>`,
    `<h1>Personal data export for ${escapeHtml(email)}</h1><p>${escapeHtml(exportedAt)}</p>`,
    ...sections,
    `<script type="application/json" id="wa-personal-data">${data.replace(/</g, "\\u003c")}</script>`,
    `</body></html>`,
  ].join("\n")
}
