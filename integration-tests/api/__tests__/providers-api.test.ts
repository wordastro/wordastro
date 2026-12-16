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

async function open(db: TestDb) {
  const { app, platform } = await openAuthApp(db, { mail: true })
  const admin = await signUp(app, "admin@example.com")
  await openRegistration(db, "editor")
  const editor = await signUp(app, "editor@example.com", "203.0.113.2")
  return { app, platform, admin, editor }
}

await describeEachTarget("providers API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("lists contracts, selects a provider, audits it and rejects bad input", async () => {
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
        providers: ["custom-mail", "core-mailer"],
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
    expect((await json<Envelope<ProviderSummary>>(selected)).data.active).toBe("custom-mail")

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
})
