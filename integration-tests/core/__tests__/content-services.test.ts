import {
  type BuiltinRole,
  createCollection,
  createEntry,
  HookEngine,
  type PluginHooks,
  providerRegistryFor,
  publishEntry,
  ROLE_CAPABILITIES,
  type ServiceContext,
  ServiceError,
  updateEntry,
} from "@wa/core"
import { entries, migrate, revisions } from "@wa/db"
import { eq } from "drizzle-orm"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb, testPlatform } from "../../helpers"

const CONTENT_CAPS = ["content:read", "content:write", "hooks.content-policy:register"]

function quietLog() {
  const lines: string[] = []
  return { lines, log: { warn: (m: string) => lines.push(m), error: (m: string) => lines.push(m) } }
}

async function setup(db: TestDb, plugins: Omit<PluginHooks, "capabilities">[] = []) {
  await migrate(db.database)
  const { platform } = testPlatform(db)
  const { lines, log } = quietLog()
  const hooks = new HookEngine(log)
  const invalidations: string[][] = []
  hooks.register({
    id: "cache",
    capabilities: [],
    hooks: { "cache:invalidate": (event) => void invalidations.push(event.tags) },
  })
  for (const plugin of plugins) hooks.register({ ...plugin, capabilities: CONTENT_CAPS })
  const as = (id: string, role: BuiltinRole): ServiceContext => ({
    platform,
    hooks,
    providers: providerRegistryFor(platform).bind(platform).providers,
    user: { id, role, capabilities: new Set(ROLE_CAPABILITIES[role]) },
  })
  await createCollection(as("admin", "administrator"), {
    slug: "posts",
    label: "Posts",
    labelSingular: "Post",
    fields: [{ slug: "subtitle", label: "Subtitle", type: "string" }],
  })
  invalidations.length = 0
  return { db, hooks, lines, invalidations, as }
}

async function rejection(promise: Promise<unknown>): Promise<ServiceError> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  )
  if (!(error instanceof ServiceError)) throw new Error(`expected a ServiceError, got ${error}`)
  return error
}

await describeEachTarget("content services and hooks", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("runs hooks by priority, then registration order", async () => {
    const order: string[] = []
    const track = (id: string, priority?: number) => ({
      id,
      hooks: { "content:afterSave": { priority, handler: () => void order.push(id) } },
    })
    db = await open()
    const { as } = await setup(db, [track("a", 200), track("b", 50), track("c"), track("d", 50)])
    await createEntry(as("u1", "author"), { collection: "posts", title: "Hello" })
    expect(order).toEqual(["b", "d", "c", "a"])
  })

  it("isolates a throwing after-hook and still saves", async () => {
    db = await open()
    const { as, lines } = await setup(db, [
      { id: "broken", hooks: { "content:afterSave": () => Promise.reject(new Error("boom")) } },
    ])
    const entry = await createEntry(as("u1", "author"), { collection: "posts", title: "Kept" })
    const rows = await db.database.client.select().from(entries).where(eq(entries.id, entry.id))
    expect(rows).toHaveLength(1)
    expect(lines.some((line) => line.includes('Plugin "broken" content:afterSave failed'))).toBe(
      true,
    )
  })

  it("lets a before-save filter change the content", async () => {
    db = await open()
    const { as } = await setup(db, [
      {
        id: "tidy",
        hooks: {
          "content:beforeSave": (event) => ({
            ...event.content,
            title: String(event.content.title).trim(),
            subtitle: "added by hook",
          }),
        },
      },
    ])
    const entry = await createEntry(as("u1", "author"), {
      collection: "posts",
      title: "  Spaced  ",
    })
    expect(entry.title).toBe("Spaced")
    expect(entry.data).toEqual({ subtitle: "added by hook" })
  })

  it("aborts the write when a before-save hook throws or rejects", async () => {
    db = await open()
    const { as } = await setup(db, [
      {
        id: "strict",
        hooks: {
          "content:beforeSave": (event) => {
            if (event.content.title === "throw") throw new Error("internal detail")
            if (event.content.title === "reject") {
              return {
                __waSandboxHookResult: true,
                version: 1,
                error: { code: "SAVE_REJECTED", reason: "Add a title before saving." },
              }
            }
          },
        },
      },
    ])
    const author = as("u1", "author")
    const failed = await rejection(createEntry(author, { collection: "posts", title: "throw" }))
    expect(failed.code).toBe("CONTENT_HOOK_ERROR")
    expect(failed.message).not.toContain("internal detail")
    const rejected = await rejection(createEntry(author, { collection: "posts", title: "reject" }))
    expect(rejected.code).toBe("SAVE_REJECTED")
    expect(rejected.message).toBe("strict: Add a title before saving.")
    expect(await db.database.client.select().from(entries)).toHaveLength(0)
  })

  it("skips a hook whose capability the plugin did not declare", async () => {
    db = await open()
    const { as, hooks, lines } = await setup(db)
    hooks.register({
      id: "nocap",
      capabilities: ["content:read"],
      hooks: { "content:beforeSave": () => ({ title: "changed" }) },
    })
    const entry = await createEntry(as("u1", "author"), { collection: "posts", title: "Same" })
    expect(entry.title).toBe("Same")
    expect(lines).toContain(
      '[hooks] Plugin "nocap" declares content:beforeSave hook without content:write capability — skipping',
    )
  })

  it("keeps a revision on update and rejects unknown fields", async () => {
    db = await open()
    const { as } = await setup(db)
    const author = as("u1", "author")
    const entry = await createEntry(author, { collection: "posts", title: "First" })
    const updated = await updateEntry(author, entry.id, {
      title: "Second",
      data: { subtitle: "x" },
    })
    expect(updated.version).toBe(2)
    const kept = await db.database.client
      .select()
      .from(revisions)
      .where(eq(revisions.entryId, entry.id))
    expect(kept).toHaveLength(1)
    expect(kept[0]?.title).toBe("Second")
    const invalid = await rejection(updateEntry(author, entry.id, { data: { nope: 1 } }))
    expect(invalid.status).toBe(422)
    expect(invalid.fields).toEqual({ nope: "is not a field of this collection" })
  })

  it("lets an author edit their own entry but not someone else's", async () => {
    db = await open()
    const { as } = await setup(db)
    const entry = await createEntry(as("u1", "author"), { collection: "posts", title: "Mine" })
    await updateEntry(as("u1", "author"), entry.id, { title: "Still mine" })
    const denied = await rejection(updateEntry(as("u2", "author"), entry.id, { title: "Taken" }))
    expect(denied.status).toBe(403)
    expect(denied.code).toBe("FORBIDDEN")
    await updateEntry(as("u3", "editor"), entry.id, { title: "Edited by editor" })
  })

  it("publishes with one invalidation event and honours a policy rejection", async () => {
    db = await open()
    const { as, invalidations } = await setup(db, [
      {
        id: "approval",
        hooks: {
          "content:beforePublish": (event) =>
            event.content.title === "Blocked"
              ? { cancel: true, reason: "Approve this entry before publishing." }
              : undefined,
        },
      },
    ])
    const author = as("u1", "author")
    const entry = await createEntry(author, { collection: "posts", title: "Ready" })
    const published = await publishEntry(author, entry.id)
    expect(published.status).toBe("published")
    expect(invalidations).toEqual([[`wa:entry:${entry.id}`, "wa:collection:posts"]])

    const blocked = await createEntry(author, { collection: "posts", title: "Blocked" })
    const rejected = await rejection(publishEntry(author, blocked.id))
    expect(rejected.code).toBe("PUBLISH_REJECTED")
    expect(rejected.message).toBe("Approve this entry before publishing.")
    expect(invalidations).toHaveLength(1)
  })

  it("answers a slug clash in the same collection with 409", async () => {
    db = await open()
    const { as } = await setup(db)
    const author = as("u1", "author")
    await createEntry(author, { collection: "posts", title: "Hello world" })
    const clash = await rejection(createEntry(author, { collection: "posts", slug: "hello-world" }))
    expect(clash.status).toBe(409)
    expect(clash.code).toBe("SLUG_CONFLICT")
  })
})
