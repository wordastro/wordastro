import { readFileSync } from "node:fs"
import { afterEach, expect, it } from "vitest"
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

interface ChangesetView {
  id: string
  kind: string
  target: string
  status: string
  source: string
  diff: { pluginId?: string; version?: number; previousActive?: number | null } | null
}

interface DefinitionVersion {
  pluginId: string
  version: number
  status: string
}

const fixture = JSON.parse(
  readFileSync(
    new URL("../../../packages/core/src/definitions/fixtures/contact-form.json", import.meta.url),
    "utf8",
  ),
) as Record<string, unknown>

async function open(db: TestDb) {
  const { app, platform, sent } = await openAuthApp(db, { mail: true })
  const admin = await signUp(app, "admin@example.com")
  await openRegistration(db, "editor")
  const editor = await signUp(app, "editor@example.com", "203.0.113.2")
  await call(app, "/wa-api/options", {
    method: "PATCH",
    body: { "site:admin_email": "owner@example.com" },
    cookie: admin,
  })
  return { app, platform, sent, admin, editor }
}

async function propose(
  app: TestApp,
  cookie: string,
  payload: Record<string, unknown>,
): Promise<ChangesetView> {
  const response = await call(app, "/wa-api/changesets", {
    body: { kind: "definition", payload },
    cookie,
  })
  expect(response.status).toBe(201)
  return (await json<Envelope<{ changeset: ChangesetView }>>(response)).data.changeset
}

async function merge(app: TestApp, cookie: string, id: string) {
  return call(app, `/wa-api/changesets/${id}/merge`, { method: "POST", cookie })
}

async function createToken(app: TestApp, cookie: string, scopes: string[]): Promise<string> {
  const response = await call(app, "/wa-api/api-tokens", {
    body: { name: "MCP", scopes },
    cookie,
  })
  expect(response.status).toBe(201)
  return (await json<Envelope<{ token: string }>>(response)).data.token
}

await describeEachTarget("changesets API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("proposes, merges once and runs the public action; merging twice conflicts", async () => {
    db = await openDb()
    const { app, admin, sent } = await open(db)

    const changeset = await propose(app, admin, fixture)
    expect(changeset).toMatchObject({
      kind: "definition",
      target: "contact-form",
      status: "pending",
      source: "user",
    })
    expect(changeset.diff).toMatchObject({
      pluginId: "contact-form",
      version: 1,
      previousActive: null,
    })

    const listed = await call(app, "/wa-api/changesets", { cookie: admin })
    expect(listed.status).toBe(200)
    const page = (await json<Envelope<{ items: ChangesetView[] }>>(listed)).data
    expect(page.items.map((item) => item.id)).toContain(changeset.id)

    const merged = await merge(app, admin, changeset.id)
    expect(merged.status).toBe(200)
    expect((await json<Envelope<ChangesetView>>(merged)).data.status).toBe("merged")

    const versions = await db.all(
      "SELECT version, status FROM definitions WHERE plugin_id = ? ORDER BY version",
      ["contact-form"],
    )
    expect(versions).toEqual([{ version: 1, status: "active" }])

    const submitted = await call(app, "/wa-api/definitions/contact-form/actions/submit", {
      body: { name: "Ada", email: "ada@example.com", message: "Hello" },
    })
    expect(submitted.status).toBe(200)
    expect(sent).toHaveLength(1)

    const twice = await merge(app, admin, changeset.id)
    expect(twice.status).toBe(409)
    expect((await json<Envelope>(twice)).error?.code).toBe("CHANGESET_NOT_PENDING")

    const audit = await db.all("SELECT action FROM audit_log WHERE object_kind = ?", ["changeset"])
    expect(audit.map((row) => row.action)).toContain("changeset.merge")
  })

  it("rejects a pending changeset and archives its draft", async () => {
    db = await openDb()
    const { app, admin } = await open(db)
    const changeset = await propose(app, admin, fixture)
    const rejected = await call(app, `/wa-api/changesets/${changeset.id}/reject`, {
      method: "POST",
      cookie: admin,
    })
    expect(rejected.status).toBe(200)
    expect((await json<Envelope<ChangesetView>>(rejected)).data.status).toBe("rejected")
    const rows = await db.all("SELECT status FROM definitions WHERE plugin_id = ?", [
      "contact-form",
    ])
    expect(rows).toEqual([{ status: "archived" }])
    const audit = await db.all("SELECT action FROM audit_log WHERE object_kind = ?", ["changeset"])
    expect(audit.map((row) => row.action)).toContain("changeset.reject")
  })

  it("reverts a merged definition changeset to the previously active version", async () => {
    db = await openDb()
    const { app, admin } = await open(db)
    const first = await propose(app, admin, fixture)
    expect((await merge(app, admin, first.id)).status).toBe(200)

    const second = await propose(app, admin, {
      ...fixture,
      collections: {
        ...(fixture.collections as Record<string, unknown>),
        entries: {
          fields: [
            ...(fixture.collections as { entries: { fields: unknown[] } }).entries.fields,
            { name: "phone", type: "tel" },
          ],
        },
      },
    })
    expect((await merge(app, admin, second.id)).status).toBe(200)

    const reverted = await call(app, `/wa-api/changesets/${second.id}/revert`, {
      method: "POST",
      cookie: admin,
    })
    expect(reverted.status).toBe(200)
    expect((await json<Envelope<ChangesetView>>(reverted)).data.status).toBe("reverted")
    const rows = await db.all(
      "SELECT version, status FROM definitions WHERE plugin_id = ? ORDER BY version",
      ["contact-form"],
    )
    expect(rows).toEqual([
      { version: 1, status: "active" },
      { version: 2, status: "archived" },
    ])
    const audit = await db.all("SELECT action FROM audit_log WHERE object_kind = ?", ["changeset"])
    expect(audit.map((row) => row.action)).toContain("changeset.revert")
  })

  it("refuses schema shrink unless the removed field is kept hidden", async () => {
    db = await openDb()
    const { app, admin } = await open(db)
    const first = await propose(app, admin, fixture)
    expect((await merge(app, admin, first.id)).status).toBe(200)

    const shrunk = {
      ...fixture,
      collections: {
        entries: {
          fields: [
            { name: "name", type: "text", required: true, maxLength: 100 },
            { name: "message", type: "textarea", required: true, maxLength: 5000 },
          ],
        },
      },
    }
    const refused = await call(app, "/wa-api/changesets", {
      body: { kind: "definition", payload: shrunk },
      cookie: admin,
    })
    expect(refused.status).toBe(422)
    expect((await json<Envelope>(refused)).error?.code).toBe("SCHEMA_SHRINK")

    const hidden = await propose(app, admin, {
      ...fixture,
      collections: {
        entries: {
          fields: [
            { name: "name", type: "text", required: true, maxLength: 100 },
            { name: "email", type: "email", required: true, hidden: true },
            { name: "message", type: "textarea", required: true, maxLength: 5000 },
          ],
        },
      },
    })
    expect(hidden.status).toBe("pending")
    expect(hidden.diff).toMatchObject({ hidden: expect.arrayContaining(["entries.email"]) })
  })

  it("forbids non-admins from proposing, listing and deciding", async () => {
    db = await openDb()
    const { app, editor } = await open(db)
    const proposeResponse = await call(app, "/wa-api/changesets", {
      body: { kind: "definition", payload: fixture },
      cookie: editor,
    })
    expect(proposeResponse.status).toBe(403)
    expect((await call(app, "/wa-api/changesets", { cookie: editor })).status).toBe(403)
    for (const action of ["merge", "reject", "revert"]) {
      const response = await call(app, `/wa-api/changesets/x/${action}`, {
        method: "POST",
        body: {},
        cookie: editor,
      })
      expect(response.status).toBe(403)
    }
  })

  it("lets the AI tool draft a pending changeset but refuses an AI/MCP merge", async () => {
    db = await openDb()
    const { app, admin } = await open(db)
    const token = await createToken(app, admin, ["full"])
    const rpc = await call(app, "/wa-api/mcp", {
      headers: { authorization: `Bearer ${token}` },
      body: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "definitions.draft", arguments: fixture },
      },
    })
    expect(rpc.status).toBe(200)
    const payload = (
      await json<{
        result?: { content?: { text: string }[]; isError?: boolean }
      }>(rpc)
    ).result
    expect(payload?.isError).toBeUndefined()
    const created = JSON.parse(payload?.content?.[0]?.text ?? "{}") as {
      changeset: ChangesetView
    }
    expect(created.changeset).toMatchObject({ kind: "definition", status: "pending", source: "ai" })

    const listed = await call(app, "/wa-api/changesets?status=pending", { cookie: admin })
    const items = (await json<Envelope<{ items: ChangesetView[] }>>(listed)).data.items
    expect(items.some((item) => item.id === created.changeset.id)).toBe(true)

    for (const action of ["merge", "reject", "revert"]) {
      const response = await call(app, `/wa-api/changesets/${created.changeset.id}/${action}`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: {},
      })
      expect(response.status).toBe(403)
      expect((await json<Envelope>(response)).error?.code).toBe("FORBIDDEN")
    }
    const rows = await db.all("SELECT status FROM changesets WHERE id = ?", [created.changeset.id])
    expect(rows).toEqual([{ status: "pending" }])
  })
})
