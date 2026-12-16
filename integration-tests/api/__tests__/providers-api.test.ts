import { readFileSync } from "node:fs"
import { providerRegistryFor } from "@wa/core"
import { afterEach, expect, it } from "vitest"
import {
  call,
  describeEachTarget,
  json,
  openAuthApp,
  openRegistration,
  signUp,
  type TestDb,
} from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string }
}

interface ProviderSummary {
  ref: string
  mode: string
  failMode: string
  operations: string[]
  providers: string[]
  active: string | null
}

interface ChangesetView {
  id: string
  kind: string
  target: string
  status: string
  diff: Record<string, unknown> | null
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
  return { app, platform, sent, admin, editor }
}

await describeEachTarget("providers API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("lists contracts, opens a select changeset, merges it and rejects bad input", async () => {
    db = await openDb()
    const { app, platform, admin, editor } = await open(db)
    providerRegistryFor(platform).register("email@1", "custom-mail", {
      send: async () => ({ id: "custom-1" }),
    })

    const listed = await call(app, "/wa-api/providers", { cookie: admin })
    expect(listed.status).toBe(200)
    const list = (await json<Envelope<ProviderSummary[]>>(listed)).data
    expect(list).toEqual([
      {
        ref: "email@1",
        mode: "exclusive",
        failMode: "closed",
        operations: ["send"],
        providers: ["custom-mail", "core-mailer", "core-log-mailer"],
        active: "core-mailer",
      },
    ])

    expect((await call(app, "/wa-api/providers", { cookie: editor })).status).toBe(403)

    const unknownProvider = await call(app, "/wa-api/providers/email@1/select", {
      body: { providerId: "missing" },
      cookie: admin,
    })
    expect(unknownProvider.status).toBe(422)
    expect((await json<Envelope>(unknownProvider)).error?.code).toBe("PROVIDER_UNAVAILABLE")

    const unknownContract = await call(app, "/wa-api/providers/email@9/select", {
      body: { providerId: "core-mailer" },
      cookie: admin,
    })
    expect(unknownContract.status).toBe(404)
    expect((await json<Envelope>(unknownContract)).error?.code).toBe("CONTRACT_VERSION_UNSUPPORTED")

    const selected = await call(app, "/wa-api/providers/email@1/select", {
      body: { providerId: "custom-mail" },
      cookie: admin,
    })
    expect(selected.status).toBe(200)
    const changeset = (await json<Envelope<{ changeset: ChangesetView }>>(selected)).data.changeset
    expect(changeset).toMatchObject({
      kind: "provider_select",
      target: "email@1",
      status: "pending",
      diff: { contract: "email@1", providerId: "custom-mail" },
    })

    const before = await db.all("SELECT value FROM options WHERE key = ?", ["provider:email@1"])
    expect(before).toEqual([])

    const merged = await call(app, `/wa-api/changesets/${changeset.id}/merge`, {
      method: "POST",
      cookie: admin,
    })
    expect(merged.status).toBe(200)
    expect((await json<Envelope<ChangesetView>>(merged)).data.status).toBe("merged")

    const option = await db.all("SELECT value FROM options WHERE key = ?", ["provider:email@1"])
    expect(option[0]?.value).toBe(JSON.stringify("custom-mail"))
    const audit = await db.all(
      "SELECT object_kind, object_id, meta FROM audit_log WHERE action = ?",
      ["provider.select"],
    )
    expect(audit).toHaveLength(1)
    expect(audit[0]?.object_id).toBe("email@1")

    const after = await call(app, "/wa-api/providers", { cookie: admin })
    const active = (await json<Envelope<ProviderSummary[]>>(after)).data[0]?.active
    expect(active).toBe("custom-mail")
  })

  it("selects core-log-mailer via changeset merge and records Contact Form email", async () => {
    db = await openDb()
    const { app, sent, admin } = await open(db)
    await call(app, "/wa-api/options", {
      method: "PATCH",
      body: { "site:admin_email": "owner@example.com" },
      cookie: admin,
    })

    const created = await call(app, "/wa-api/definitions", { body: fixture, cookie: admin })
    expect(created.status).toBe(201)
    const draft = (await json<Envelope<{ changeset: ChangesetView }>>(created)).data

    const selected = await call(app, "/wa-api/providers/email@1/select", {
      body: { providerId: "core-log-mailer" },
      cookie: admin,
    })
    expect(selected.status).toBe(200)
    const changeset = (await json<Envelope<{ changeset: ChangesetView }>>(selected)).data.changeset
    expect(changeset).toMatchObject({
      kind: "provider_select",
      target: "email@1",
      status: "pending",
      diff: { contract: "email@1", providerId: "core-log-mailer" },
    })

    const mergedProvider = await call(app, `/wa-api/changesets/${changeset.id}/merge`, {
      method: "POST",
      cookie: admin,
    })
    expect(mergedProvider.status).toBe(200)
    const mergedDefinition = await call(app, `/wa-api/changesets/${draft.changeset.id}/merge`, {
      method: "POST",
      cookie: admin,
    })
    expect(mergedDefinition.status).toBe(200)

    const submitted = await call(app, "/wa-api/definitions/contact-form/actions/submit", {
      body: { name: "Ada", email: "ada@example.com", message: "Hello there" },
    })
    expect(submitted.status).toBe(200)
    expect((await json<Envelope<{ response: unknown }>>(submitted)).data.response).toEqual({
      ok: true,
    })
    expect(sent).toHaveLength(0)

    const audit = await db.all(
      "SELECT action, object_kind, object_id, meta FROM audit_log WHERE action = ?",
      ["mail.logged"],
    )
    expect(audit).toHaveLength(1)
    expect(audit[0]?.object_kind).toBe("mail")
    expect(audit[0]?.object_id).toBe("owner@example.com")
    const rawMeta = audit[0]?.meta
    const meta =
      typeof rawMeta === "string"
        ? (JSON.parse(rawMeta) as Record<string, unknown>)
        : (rawMeta as Record<string, unknown>)
    expect(meta).toEqual({
      to: ["owner@example.com"],
      cc: [],
      bcc: [],
      subject: "New message from Ada",
      text: "Name: Ada\nEmail: ada@example.com\n\nHello there",
    })

    const records = await db.all("SELECT id FROM definition_records WHERE plugin_id = ?", [
      "contact-form",
    ])
    expect(records).toHaveLength(1)
  })
})
