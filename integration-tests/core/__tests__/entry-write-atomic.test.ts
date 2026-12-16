import {
  type BuiltinRole,
  createCollection,
  createEntry,
  HookEngine,
  providerRegistryFor,
  publishEntry,
  ROLE_CAPABILITIES,
  type ServiceContext,
  updateEntry,
} from "@wa/core"
import { entries, migrate, redirects, revisions } from "@wa/db"
import { eq } from "drizzle-orm"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb, testPlatform } from "../../helpers"

async function setup(db: TestDb) {
  await migrate(db.database)
  const { platform } = testPlatform(db)
  const hooks = new HookEngine({ warn() {}, error() {} })
  const as = (role: BuiltinRole): ServiceContext => ({
    platform,
    hooks,
    providers: providerRegistryFor(platform).bind(platform).providers,
    user: { id: "admin", role, capabilities: new Set(ROLE_CAPABILITIES[role]) },
  })
  const admin = as("administrator")
  await createCollection(admin, { slug: "posts", label: "Posts", labelSingular: "Post" })
  const entry = await createEntry(admin, { collection: "posts", title: "Before", slug: "before" })
  return { admin, entry, client: platform.db.client }
}

await describeEachTarget("atomic entry write with revision", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("saves the entry and exactly one revision of the result", async () => {
    db = await open()
    const { admin, entry, client } = await setup(db)
    const saved = await updateEntry(admin, entry.id, { title: "After" })
    expect(saved.version).toBe(entry.version + 1)
    const rows = await client.select().from(revisions).where(eq(revisions.entryId, entry.id))
    expect(rows.map((row) => [row.kind, row.title])).toEqual([["manual", "After"]])
  })

  it("rolls the entry back when the revision insert fails", async () => {
    db = await open()
    const { admin, entry, client } = await setup(db)
    await db.exec(
      "CREATE TRIGGER fail_revision BEFORE INSERT ON revisions BEGIN SELECT RAISE(ABORT, 'revision failed'); END",
    )
    await expect(updateEntry(admin, entry.id, { title: "After" })).rejects.toThrow()
    const [row] = await client.select().from(entries).where(eq(entries.id, entry.id))
    expect(row?.title).toBe("Before")
    expect(row?.version).toBe(entry.version)
  })

  it("keeps no revision when the entry update fails", async () => {
    db = await open()
    const { admin, entry, client } = await setup(db)
    await db.exec(
      "CREATE TRIGGER fail_entry BEFORE UPDATE ON entries BEGIN SELECT RAISE(ABORT, 'entry failed'); END",
    )
    await expect(updateEntry(admin, entry.id, { title: "After" })).rejects.toThrow()
    const rows = await client.select().from(revisions).where(eq(revisions.entryId, entry.id))
    expect(rows).toHaveLength(0)
  })

  it("links the publish revision and records an old-slug redirect for live entries", async () => {
    db = await open()
    const { admin, entry, client } = await setup(db)
    const live = await publishEntry(admin, entry.id)
    const [revision] = await client.select().from(revisions).where(eq(revisions.entryId, entry.id))
    expect(live.liveRevisionId).toBe(revision?.id)
    await updateEntry(admin, entry.id, { slug: "renamed" })
    const [redirect] = await client.select().from(redirects)
    expect(redirect).toMatchObject({
      source: "slug:posts:en:before",
      target: `entry:${entry.id}`,
      code: 301,
    })
  })
})
