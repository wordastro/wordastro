import { readFileSync } from "node:fs"
import { drainOutbox } from "@wa/core"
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
  error?: { code: string; fields?: Record<string, string> }
}

interface VersionView {
  pluginId: string
  version: number
  status: string
}

interface CreateView {
  changeset: { id: string; status: string; kind: string }
  definition: VersionView
}

interface RunView {
  response: Record<string, unknown>
  events: string[]
}

const fixture = JSON.parse(
  readFileSync(
    new URL("../../../packages/core/src/definitions/fixtures/contact-form.json", import.meta.url),
    "utf8",
  ),
) as Record<string, unknown>

const flowFixture = JSON.parse(
  readFileSync(
    new URL(
      "../../../packages/core/src/definitions/fixtures/contact-form-flow.json",
      import.meta.url,
    ),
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

await describeEachTarget("definitions API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("creates, activates and runs the Contact Form definition", async () => {
    db = await openDb()
    const { app, sent, admin, editor } = await open(db)

    const forbiddenCreate = await call(app, "/wa-api/definitions", {
      body: fixture,
      cookie: editor,
    })
    expect(forbiddenCreate.status).toBe(403)
    expect((await json<Envelope>(forbiddenCreate)).error?.code).toBe("FORBIDDEN")

    const created = await call(app, "/wa-api/definitions", { body: fixture, cookie: admin })
    expect(created.status).toBe(201)
    const draft = (await json<Envelope<CreateView>>(created)).data
    expect(draft.definition).toMatchObject({
      pluginId: "contact-form",
      version: 1,
      status: "draft",
    })
    expect(draft.changeset).toMatchObject({ kind: "definition", status: "pending" })

    const listed = await call(app, "/wa-api/definitions", { cookie: admin })
    expect(listed.status).toBe(200)
    const groups = (await json<Envelope<{ pluginId: string; versions: VersionView[] }[]>>(listed))
      .data
    expect(groups[0]?.pluginId).toBe("contact-form")
    expect(groups[0]?.versions.map((item) => item.version)).toEqual([1])

    const activated = await call(app, `/wa-api/changesets/${draft.changeset.id}/merge`, {
      method: "POST",
      cookie: admin,
    })
    expect(activated.status).toBe(200)
    expect((await json<Envelope<{ status: string }>>(activated)).data.status).toBe("merged")

    const submitted = await call(app, "/wa-api/definitions/contact-form/actions/submit", {
      body: {
        to: "attacker@example.com",
        name: "Ada",
        email: "ada@example.com",
        message: "Hello there",
      },
    })
    expect(submitted.status).toBe(200)
    expect((await json<Envelope<RunView>>(submitted)).data.response).toEqual({ ok: true })

    const records = await db.all(
      "SELECT plugin_id, collection, data FROM definition_records WHERE plugin_id = ?",
      ["contact-form"],
    )
    expect(records).toHaveLength(1)
    expect(records[0]?.collection).toBe("entries")
    const stored =
      typeof records[0]?.data === "string"
        ? JSON.parse(records[0].data as string)
        : records[0]?.data
    expect(stored).toEqual({ name: "Ada", email: "ada@example.com", message: "Hello there" })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      to: "owner@example.com",
      subject: "New message from Ada",
    })
    expect(sent[0]?.to).not.toContain("attacker@example.com")

    const injected = await call(app, "/wa-api/definitions/contact-form/actions/submit", {
      body: { name: "Ada\r\nBcc: x@y", email: "ada@example.com", message: "Hi" },
    })
    expect(injected.status).toBe(200)
    expect(sent).toHaveLength(2)
    expect(sent[1]?.subject).toBe("New message from Ada Bcc: x@y")
    expect(sent[1]?.subject).not.toMatch(/[\r\n]/)

    const templateTo = await call(app, "/wa-api/definitions", {
      body: {
        ...fixture,
        id: "template-recipient",
        actions: {
          submit: {
            public: true,
            steps: [{ call: "email.send", input: { to: "{{input.email}}", subject: "x" } }],
          },
        },
      },
      cookie: admin,
    })
    expect(templateTo.status).toBe(422)
    expect((await json<Envelope>(templateTo)).error?.code).toBe("VALIDATION_ERROR")

    const templateArray = await call(app, "/wa-api/definitions", {
      body: {
        ...fixture,
        id: "template-recipient-array",
        actions: {
          submit: {
            public: true,
            steps: [{ call: "email.send", input: { to: ["{{input.email}}"], subject: "x" } }],
          },
        },
      },
      cookie: admin,
    })
    expect(templateArray.status).toBe(422)
    expect((await json<Envelope>(templateArray)).error?.code).toBe("VALIDATION_ERROR")

    const invalid = await call(app, "/wa-api/definitions/contact-form/actions/submit", {
      body: { name: "Ada", email: "not-an-email", message: "Hello" },
    })
    expect(invalid.status).toBe(422)
    const invalidBody = await json<Envelope>(invalid)
    expect(invalidBody.error?.code).toBe("VALIDATION_ERROR")
    expect(invalidBody.error?.fields?.email).toEqual(expect.any(String))

    const v2Body = {
      ...fixture,
      version: 2,
      actions: {
        ...(fixture.actions as Record<string, unknown>),
        archive: { public: false, steps: [{ respond: { archived: true } }] },
      },
    }
    const second = await call(app, "/wa-api/definitions", { body: v2Body, cookie: admin })
    expect(second.status).toBe(201)
    const secondData = (await json<Envelope<CreateView>>(second)).data
    expect(secondData.definition.version).toBe(2)
    const activatedV2 = await call(app, `/wa-api/changesets/${secondData.changeset.id}/merge`, {
      method: "POST",
      cookie: admin,
    })
    expect(activatedV2.status).toBe(200)

    const rows = await db.all(
      "SELECT version, status FROM definitions WHERE plugin_id = ? ORDER BY version",
      ["contact-form"],
    )
    expect(rows).toEqual([
      { version: 1, status: "archived" },
      { version: 2, status: "active" },
    ])
    const audit = await db.all("SELECT action, object_id FROM audit_log WHERE action = ?", [
      "definition.activate",
    ])
    expect(audit).toHaveLength(2)

    const nonPublic = await call(app, "/wa-api/definitions/contact-form/actions/archive", {
      body: {},
    })
    expect(nonPublic.status).toBe(403)
    expect((await json<Envelope>(nonPublic)).error?.code).toBe("FORBIDDEN")
  })

  it("starts a definition flow on emit and drains its email job to done", async () => {
    db = await openDb()
    const { app, platform, admin } = await open(db)

    const providerSelected = await call(app, "/wa-api/providers/email@1/select", {
      body: { providerId: "core-log-mailer" },
      cookie: admin,
    })
    expect(providerSelected.status).toBe(200)
    const providerChangeset = (
      await json<Envelope<{ changeset: { id: string } }>>(providerSelected)
    ).data.changeset
    const providerMerged = await call(app, `/wa-api/changesets/${providerChangeset.id}/merge`, {
      method: "POST",
      cookie: admin,
    })
    expect(providerMerged.status).toBe(200)

    const created = await call(app, "/wa-api/definitions", {
      body: flowFixture,
      cookie: admin,
    })
    expect(created.status).toBe(201)
    const draft = (await json<Envelope<CreateView>>(created)).data
    expect(draft.definition).toMatchObject({
      pluginId: "contact-form-flow",
      version: 1,
      status: "draft",
    })
    const merged = await call(app, `/wa-api/changesets/${draft.changeset.id}/merge`, {
      method: "POST",
      cookie: admin,
    })
    expect(merged.status).toBe(200)

    const submitted = await call(app, "/wa-api/definitions/contact-form-flow/actions/submit", {
      body: { name: "Ada", email: "ada@example.com", message: "Hello there" },
    })
    expect(submitted.status).toBe(200)
    expect((await json<Envelope<RunView>>(submitted)).data).toEqual({
      response: { ok: true },
      events: ["contact.received"],
    })

    const records = await db.all("SELECT id FROM definition_records WHERE plugin_id = ?", [
      "contact-form-flow",
    ])
    expect(records).toHaveLength(1)
    const recordId = String(records[0]?.id)
    const flows = await db.all(
      "SELECT id, flow, trigger_event, status FROM provider_flows WHERE id = ?",
      [`contact.notify-admin@1:${recordId}`],
    )
    expect(flows).toEqual([
      {
        id: `contact.notify-admin@1:${recordId}`,
        flow: "contact.notify-admin@1",
        trigger_event: "contact.received",
        status: "running",
      },
    ])
    const jobs = await db.all("SELECT hook, flow_id, status FROM jobs WHERE flow_id = ?", [
      flows[0]?.id,
    ])
    expect(jobs).toEqual([
      { hook: "provider:email@1.send", flow_id: flows[0]?.id, status: "queued" },
    ])

    const drained = await drainOutbox(platform, {
      now: new Date(Date.now() + 60_000),
      workerId: "test",
    })
    expect(drained).toEqual({ done: 1, retried: 0, failed: 0 })
    const after = await db.all("SELECT status FROM provider_flows WHERE id = ?", [flows[0]?.id])
    expect(after).toEqual([{ status: "done" }])
    const audit = await db.all(
      "SELECT object_kind, object_id, meta FROM audit_log WHERE action = ?",
      ["mail.logged"],
    )
    expect(audit).toHaveLength(1)
    expect(audit[0]?.object_kind).toBe("mail")
    expect(audit[0]?.object_id).toBe("owner@example.com")
    const meta =
      typeof audit[0]?.meta === "string" ? JSON.parse(audit[0].meta as string) : audit[0]?.meta
    expect(meta).toMatchObject({ to: ["owner@example.com"], subject: "New contact form message" })
  })

  it("returns 503 PROVIDER_UNAVAILABLE and stores nothing when email send fails", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db, { mail: false })
    const admin = await signUp(app, "admin@example.com")
    await call(app, "/wa-api/options", {
      method: "PATCH",
      body: { "site:admin_email": "owner@example.com" },
      cookie: admin,
    })
    const created = await call(app, "/wa-api/definitions", { body: fixture, cookie: admin })
    expect(created.status).toBe(201)
    const draft = (await json<Envelope<CreateView>>(created)).data
    const activated = await call(app, `/wa-api/changesets/${draft.changeset.id}/merge`, {
      method: "POST",
      cookie: admin,
    })
    expect(activated.status).toBe(200)

    const failed = await call(app, "/wa-api/definitions/contact-form/actions/submit", {
      body: { name: "Ada", email: "ada@example.com", message: "Hello" },
    })
    expect(failed.status).toBe(503)
    expect((await json<Envelope>(failed)).error?.code).toBe("PROVIDER_UNAVAILABLE")

    const records = await db.all("SELECT id FROM definition_records WHERE plugin_id = ?", [
      "contact-form",
    ])
    expect(records).toHaveLength(0)
  })
})
