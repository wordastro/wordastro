import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { migrate } from "@wa/db"
import type { Platform } from "@wa/platform"
import { node } from "@wa/platform/node"
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp } from "../app.ts"
import type { AuthRuntime } from "../auth/runtime.ts"
import { HookEngine } from "../hooks/engine.ts"
import { saveAgentTurn } from "../services/ai-conversations.ts"
import type { ServiceContext } from "../services/context.ts"

function fakeAuth(platform: Platform, id: string): AuthRuntime {
  return {
    platform,
    siteUrl: "http://site.test",
    secret: async () => "secret",
    auth: async () =>
      ({
        api: {
          getSession: async () => ({
            user: { id, email: `${id}@test.dev`, name: id, role: "administrator", disabled: false },
          }),
        },
      }) as unknown as Awaited<ReturnType<AuthRuntime["auth"]>>,
  }
}

let platform: Platform | null = null
let dir = ""

async function openPlatform(): Promise<Platform> {
  dir = mkdtempSync(join(tmpdir(), "wa-ai-route-"))
  const created = await node({
    db: { url: `file:${join(dir, "test.db")}` },
    storage: { kind: "local", dir: join(dir, "media") },
    images: false,
    mail: false,
  }).create()
  await migrate(created.db)
  platform = created
  return created
}

afterEach(async () => {
  await platform?.dispose?.()
  platform = null
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = ""
})

describe("POST /ai/agent", () => {
  it("returns 404 for another user's conversation without calling the agent transport", async () => {
    const db = await openPlatform()
    const run = vi.fn(async () => ({ response: "should not run" }))
    ;(db as unknown as { ai: unknown }).ai = { run }
    const ownerCtx = {
      platform: db,
      user: { id: "u1", role: "administrator", capabilities: new Set(["ai:build"]) },
      hooks: new HookEngine(),
      origin: { source: "api" },
    } as unknown as ServiceContext
    const conversationId = await saveAgentTurn(ownerCtx, {
      userText: "mine",
      reply: { message: "ok", toolCalls: [], changesets: [], entries: [] },
    })
    const app = createApp(db, "node", { siteUrl: "http://site.test", auth: fakeAuth(db, "u2") })
    const response = await app.request("http://site.test/wa-api/ai/agent", {
      method: "POST",
      headers: { "content-type": "application/json", "x-wa-request": "1" },
      body: JSON.stringify({
        conversationId,
        messages: [{ role: "user", content: "hijack" }],
      }),
    })
    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({
      success: false,
      error: { code: "NOT_FOUND" },
    })
    expect(run).not.toHaveBeenCalled()
  })
})
