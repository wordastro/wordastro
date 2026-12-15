import { afterEach, expect, it, vi } from "vitest"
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

interface RedirectBody {
  id: string
  source: string
  target: string | null
  match: string
  code: number
  enabled: boolean
  hits: number
}

vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("redirects API", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("creates, edits, lists and deletes redirect rules", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")

    const created = await call(app, "/wa-api/redirects", {
      cookie: admin,
      body: {
        source: "/old-post/",
        target: "/new-post/",
        match: "exact",
        code: 301,
        category: "content",
      },
    })
    expect(created.status, await created.clone().text()).toBe(201)
    const rule = (await json<Envelope<RedirectBody>>(created)).data
    expect(rule).toMatchObject({
      source: "/old-post/",
      target: "/new-post/",
      match: "exact",
      code: 301,
      enabled: true,
      hits: 0,
    })

    const duplicate = await call(app, "/wa-api/redirects", {
      cookie: admin,
      body: { source: "/old-post/", target: "/other/" },
    })
    expect(duplicate.status).toBe(409)

    const regex = await call(app, "/wa-api/redirects", {
      cookie: admin,
      body: { source: "^/old/(\\d+)$", target: "/archive/$1/", match: "regex", code: 302 },
    })
    expect(regex.status, await regex.clone().text()).toBe(201)

    const gone = await call(app, "/wa-api/redirects", {
      cookie: admin,
      body: { source: "/removed/", match: "exact", code: 410 },
    })
    expect(gone.status).toBe(201)

    const invalidTarget = await call(app, "/wa-api/redirects", {
      cookie: admin,
      body: { source: "/bad/", target: "javascript:alert(1)" },
    })
    expect(invalidTarget.status).toBe(422)
    expect((await json<Envelope>(invalidTarget)).error?.fields?.target).toBeDefined()

    const invalidRegex = await call(app, "/wa-api/redirects", {
      cookie: admin,
      body: { source: "(unclosed", target: "/x/", match: "regex" },
    })
    expect(invalidRegex.status).toBe(422)
    expect((await json<Envelope>(invalidRegex)).error?.fields?.source).toBeDefined()

    const list = await json<Envelope<RedirectBody[]>>(
      await call(app, "/wa-api/redirects", { cookie: admin }),
    )
    expect(list.data).toHaveLength(3)

    const patched = await call(app, `/wa-api/redirects/${rule.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { enabled: false, target: "/newer/" },
    })
    expect(patched.status).toBe(200)
    expect((await json<Envelope<RedirectBody>>(patched)).data).toMatchObject({
      enabled: false,
      target: "/newer/",
    })

    const removed = await call(app, `/wa-api/redirects/${rule.id}`, {
      method: "DELETE",
      cookie: admin,
    })
    expect(removed.status).toBe(200)
    const after = await json<Envelope<RedirectBody[]>>(
      await call(app, "/wa-api/redirects", { cookie: admin }),
    )
    expect(after.data.map((item) => item.id)).not.toContain(rule.id)
  })

  it("requires the settings capability", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    await signUp(app, "admin@example.com")
    await openRegistration(db, "editor")
    const editor = await signUp(app, "editor@example.com")
    const denied = await call(app, "/wa-api/redirects", {
      cookie: editor,
      body: { source: "/x/", target: "/y/" },
    })
    expect(denied.status).toBe(403)
    expect((await call(app, "/wa-api/redirects", { cookie: editor })).status).toBe(403)
  })

  it("imports redirects from JSON and CSV and skips duplicates", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    await call(app, "/wa-api/redirects", {
      cookie: admin,
      body: { source: "/already/", target: "/hello-world/" },
    })
    const imported = await call(app, "/wa-api/redirects/import", {
      cookie: admin,
      body: {
        format: "json",
        data: JSON.stringify([
          { source: "/already/", target: "/duplicate/" },
          {
            source: "^/legacy/(\\d+)$",
            target: "/hello-world/?n=$1",
            regex: true,
            action_code: 302,
          },
          { source: "/removed-old/", action_code: 410 },
        ]),
      },
    })
    expect(imported.status, await imported.clone().text()).toBe(201)
    expect(
      (await json<Envelope<{ created: number; skipped: number }>>(imported)).data,
    ).toMatchObject({
      created: 2,
      skipped: 1,
    })
    const csv = await call(app, "/wa-api/redirects/import", {
      cookie: admin,
      body: {
        format: "csv",
        data: 'source,target,code\n"/csv-old/","/hello-world/",301\nbad-target-only,,301\n',
      },
    })
    expect(csv.status).toBe(201)
    const result = (
      await json<Envelope<{ created: number; skipped: number; errors: string[] }>>(csv)
    ).data
    expect(result.created).toBe(1)
    expect(result.errors).toHaveLength(1)
    const invalid = await call(app, "/wa-api/redirects/import", {
      cookie: admin,
      body: { format: "json", data: "{not json" },
    })
    expect(invalid.status).toBe(422)
  })
})
