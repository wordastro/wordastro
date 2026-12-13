import { afterEach, expect, it, vi } from "vitest"
import {
  call,
  describeEachTarget,
  json,
  openAuthApp,
  openRegistration,
  signUp,
  type TestApp,
  type TestDb,
} from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string; fields?: Record<string, string> }
}
interface CommentBody {
  id: string
  status: string
  parentId: string | null
  userId: string | null
  content: string
  entryTitle: string | null
  entryApproved: number
  parentAuthor: string | null
}
interface CommentPage {
  items: CommentBody[]
  total: number
  counts: Record<string, number>
}

vi.setConfig({ testTimeout: 30_000 })

const VISITOR = { authorName: "Visitor", authorEmail: "visitor@example.com" }

async function entry(app: TestApp, cookie: string, body: Record<string, unknown>, publish = true) {
  const created = await call(app, "/wa-api/entries", {
    cookie,
    body: { collection: "posts", ...body },
  })
  const { id } = (await json<Envelope<{ id: string }>>(created)).data
  if (publish) await call(app, `/wa-api/entries/${id}/publish`, { method: "POST", cookie })
  return id
}

/** A visitor comment; each call uses its own IP so the per-IP rate limit stays out of the way. */
let ipSeq = 0
function submit(app: TestApp, entryId: string, body: Record<string, unknown>, cookie?: string) {
  ipSeq += 1
  return call(app, `/wa-api/entries/${entryId}/comments`, {
    body: { ...VISITOR, content: "Nice post", ...body },
    cookie,
    ip: `198.51.100.${ipSeq % 250}`,
  })
}

async function open(db: TestDb) {
  const { app } = await openAuthApp(db)
  const admin = await signUp(app, "admin@example.com")
  await openRegistration(db, "subscriber")
  const subscriber = await signUp(app, "reader@example.com")
  await call(app, "/wa-api/collections", {
    cookie: admin,
    body: { slug: "posts", label: "Posts", labelSingular: "Post", supports: ["title", "comments"] },
  })
  const post = await entry(app, admin, { title: "Open post" })
  return { app, admin, subscriber, post }
}

const list = async (app: TestApp, cookie: string, query = "") =>
  (await json<Envelope<CommentPage>>(await call(app, `/wa-api/comments${query}`, { cookie }))).data

const bulk = (app: TestApp, cookie: string, action: string, ids: string[]) =>
  call(app, "/wa-api/comments/bulk", { cookie, body: { action, ids } })

await describeEachTarget("comments API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("accepts a visitor comment as pending and stores only the IP hash", async () => {
    db = await openDb()
    const { app, admin, post } = await open(db)
    const response = await call(app, `/wa-api/entries/${post}/comments`, {
      body: { ...VISITOR, content: "<b>Hello</b>" },
      ip: "203.0.113.77",
      headers: { "user-agent": "TestAgent/1.0" },
      csrf: false,
    })
    expect(response.status).toBe(201)
    const receipt = (await json<Envelope<{ id: string; status: string }>>(response)).data
    expect(receipt.status).toBe("pending")
    const [row] = await db.all("SELECT * FROM comments WHERE id = ?", [receipt.id])
    expect(row?.author_ip_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(row)).not.toContain("203.0.113.77")
    expect(row?.user_agent).toBe("TestAgent/1.0")
    expect(row?.content).toBe("<b>Hello</b>")
    // Name and email are required for visitors by default.
    const anonymous = await submit(app, post, { authorName: "", authorEmail: "" })
    expect(anonymous.status).toBe(422)
    // A moderator's own comment is approved at once.
    const own = await submit(app, post, {}, admin)
    expect((await json<Envelope<{ status: string }>>(own)).data.status).toBe("approved")
  })

  it("rejects closed, draft, protected and unknown entries, foreign parents and honeypots", async () => {
    db = await openDb()
    const { app, admin, post } = await open(db)
    const closed = await entry(app, admin, { title: "Closed", commentStatus: "closed" })
    const draft = await entry(app, admin, { title: "Draft" }, false)
    const locked = await entry(app, admin, { title: "Locked", password: "secret" })
    expect((await submit(app, closed, {})).status).toBe(403)
    expect((await submit(app, draft, {})).status).toBe(404)
    expect((await submit(app, locked, {})).status).toBe(403)
    expect((await submit(app, "01UNKNOWN", {})).status).toBe(404)

    const other = await entry(app, admin, { title: "Other" })
    const foreign = await json<Envelope<{ id: string }>>(await submit(app, other, {}, admin))
    const wrongParent = await submit(app, post, { parentId: foreign.data.id })
    expect(wrongParent.status).toBe(422)
    expect((await json<Envelope>(wrongParent)).error?.fields?.parentId).toBeDefined()
    const pending = await json<Envelope<{ id: string }>>(await submit(app, post, {}))
    expect((await submit(app, post, { parentId: pending.data.id })).status).toBe(422)

    const trapped = await submit(app, post, { phone: "555" })
    expect(trapped.status).toBe(201)
    const [stored] = await db.all("SELECT count(*) AS total FROM comments WHERE entry_id = ?", [
      post,
    ])
    expect(Number(stored?.total)).toBe(1)
  })

  it("moderates: approve, spam, trash, restore, delete and reply", async () => {
    db = await openDb()
    const { app, admin, subscriber, post } = await open(db)
    const { id } = (await json<Envelope<{ id: string }>>(await submit(app, post, {}))).data

    expect((await call(app, "/wa-api/comments", { cookie: subscriber })).status).toBe(403)
    expect((await bulk(app, subscriber, "approve", [id])).status).toBe(403)

    expect((await bulk(app, admin, "approve", [id])).status).toBe(200)
    const approved = await list(app, admin, "?status=approved")
    expect(approved.items.map((item) => item.id)).toEqual([id])
    expect(approved.items[0]?.entryTitle).toBe("Open post")
    expect(approved.items[0]?.entryApproved).toBe(1)

    // Delete is refused outside spam and trash.
    expect((await bulk(app, admin, "delete", [id])).status).toBe(409)

    await bulk(app, admin, "trash", [id])
    expect((await list(app, admin, "?status=trash")).items).toHaveLength(1)
    await bulk(app, admin, "restore", [id])
    const restored = await json<Envelope<CommentBody>>(
      await call(app, `/wa-api/comments/${id}`, { cookie: admin }),
    )
    expect(restored.data.status).toBe("approved")

    const reply = await call(app, `/wa-api/comments/${id}/reply`, {
      cookie: admin,
      body: { content: "Thanks!" },
    })
    expect(reply.status).toBe(201)
    const replied = (await json<Envelope<CommentBody>>(reply)).data
    expect(replied).toMatchObject({ parentId: id, status: "approved", parentAuthor: "Visitor" })
    expect(replied.userId).toBeTruthy()

    const edited = await call(app, `/wa-api/comments/${id}`, {
      method: "PATCH",
      cookie: admin,
      body: { content: "Edited", authorName: "Renamed" },
    })
    expect((await json<Envelope<CommentBody>>(edited)).data.content).toBe("Edited")

    await bulk(app, admin, "spam", [id])
    expect((await list(app, admin, "?status=spam")).items).toHaveLength(1)
    expect((await bulk(app, admin, "delete", [id])).status).toBe(200)
    expect((await call(app, `/wa-api/comments/${id}`, { cookie: admin })).status).toBe(404)
    // The reply goes with its parent (ON DELETE CASCADE needs foreign keys on).
    expect(await db.all("SELECT id FROM comments WHERE parent_id = ?", [id])).toEqual([])
    expect((await call(app, `/wa-api/comments/${replied.id}`, { cookie: admin })).status).toBe(404)
  })

  it("filters the list and counts every tab", async () => {
    db = await openDb()
    const { app, admin, post } = await open(db)
    const first = (
      await json<Envelope<{ id: string }>>(await submit(app, post, { content: "apple pie" }))
    ).data
    await submit(app, post, { content: "banana bread" })
    const spam = (
      await json<Envelope<{ id: string }>>(await submit(app, post, { content: "cheap pills" }))
    ).data
    await bulk(app, admin, "approve", [first.id])
    await bulk(app, admin, "spam", [spam.id])
    await submit(app, post, { content: "my own words" }, admin)

    const all = await list(app, admin)
    expect(all.counts).toMatchObject({
      all: 3,
      mine: 1,
      pending: 1,
      approved: 2,
      spam: 1,
      trash: 0,
    })
    expect(all.total).toBe(3)
    expect((await list(app, admin, "?status=pending")).items.map((item) => item.content)).toEqual([
      "banana bread",
    ])
    expect((await list(app, admin, "?status=mine")).items).toHaveLength(1)
    expect((await list(app, admin, "?s=apple")).items.map((item) => item.id)).toEqual([first.id])
    expect((await list(app, admin, "?comment_type=pings")).total).toBe(0)
    expect((await list(app, admin, `?entry=${post}`)).total).toBe(3)
    expect((await list(app, admin, "?entry=01OTHER")).total).toBe(0)
  })
})
