import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { definitions, migrate, nowIso, ulid } from "@wa/db"
import type { Platform } from "@wa/platform"
import { node } from "@wa/platform/node"
import { describe, expect, it } from "vitest"
import { createApp } from "../app.ts"
import type { AuthRuntime } from "../auth/runtime.ts"

function fakeAuth(
  platform: Platform,
  session: { id: string; email: string; name: string; role: string } | null,
): AuthRuntime {
  return {
    platform,
    siteUrl: "http://site.test",
    secret: async () => "secret",
    auth: async () =>
      ({
        api: {
          getSession: async () => (session ? { user: { ...session, disabled: false } } : null),
        },
      }) as unknown as Awaited<ReturnType<AuthRuntime["auth"]>>,
  }
}

async function setup(session: { id: string; email: string; name: string; role: string } | null) {
  const dir = mkdtempSync(join(tmpdir(), "wa-def-route-"))
  const platform = await node({
    db: { url: `file:${join(dir, "test.db")}` },
    storage: { kind: "local", dir: join(dir, "media") },
    images: false,
    mail: false,
  }).create()
  await migrate(platform.db)
  await platform.db.client.insert(definitions).values({
    id: ulid(),
    pluginId: "test-plugin",
    version: 1,
    status: "active",
    source: "user",
    createdAt: nowIso(),
    body: {
      id: "test-plugin",
      name: "Test",
      version: 1,
      collections: { entries: { fields: [{ name: "name", type: "text", required: true }] } },
      actions: {
        member: { access: "member", steps: [{ respond: { ok: true } }] },
        submit: {
          public: true,
          steps: [{ validate: "entries" }, { respond: { ok: true } }],
        },
      },
    },
  })
  const app = createApp(platform, "node", {
    siteUrl: "http://site.test",
    auth: fakeAuth(platform, session),
  })
  return {
    app,
    cleanup: async () => {
      await platform.dispose?.()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

function formRequest(action: string, fields: Record<string, string>, origin = "http://site.test") {
  return new Request(`http://site.test/wa-api/definitions/test-plugin/actions/${action}/form`, {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(fields).toString(),
  })
}

describe("definition form action route", () => {
  it("returns 303 ok and uses same-origin _return", async () => {
    const { app, cleanup } = await setup({
      id: "u1",
      email: "a@b.c",
      name: "Ada",
      role: "subscriber",
    })
    try {
      const response = await app.fetch(formRequest("member", { _return: "/thanks", name: "Ada" }))
      expect(response.status).toBe(303)
      expect(response.headers.get("location")).toBe("/thanks#wa-form-test-plugin-ok")
      const foreign = await app.fetch(
        formRequest("member", { _return: "https://evil.test/x", name: "Ada" }),
      )
      expect(foreign.headers.get("location")).toBe("/#wa-form-test-plugin-ok")
    } finally {
      await cleanup()
    }
  })

  it("returns 303 invalid for validation errors", async () => {
    const { app, cleanup } = await setup(null)
    try {
      const response = await app.fetch(formRequest("submit", { _return: "/contact" }))
      expect(response.status).toBe(303)
      expect(response.headers.get("location")).toBe("/contact#wa-form-test-plugin-invalid")
    } finally {
      await cleanup()
    }
  })

  it("returns 303 auth when a member action has no user", async () => {
    const { app, cleanup } = await setup(null)
    try {
      const response = await app.fetch(formRequest("member", { _return: "/contact" }))
      expect(response.status).toBe(303)
      expect(response.headers.get("location")).toBe("/contact#wa-form-test-plugin-auth")
    } finally {
      await cleanup()
    }
  })

  it("rejects a foreign Origin", async () => {
    const { app, cleanup } = await setup(null)
    try {
      const response = await app.fetch(formRequest("submit", {}, "http://evil.test"))
      expect(response.status).toBe(403)
      expect(await response.json()).toMatchObject({
        success: false,
        error: { code: "CSRF_REJECTED" },
      })
    } finally {
      await cleanup()
    }
  })
})
