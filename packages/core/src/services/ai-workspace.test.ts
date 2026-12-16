import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { definitions, ensureCoreContent, migrate, nowIso, ulid } from "@wa/db"
import type { Platform } from "@wa/platform"
import { node } from "@wa/platform/node"
import { afterEach, describe, expect, it } from "vitest"
import { HookEngine } from "../hooks/engine.ts"
import { agentWorkspace } from "./ai-workspace.ts"
import type { ServiceContext } from "./context.ts"
import { createEntry } from "./entries.ts"

const caps = [
  "ai:build",
  "settings:manage",
  "content:read",
  "content:read_drafts",
  "content:create",
  "content:edit_own",
]

const context = (platform: Platform): ServiceContext =>
  ({
    platform,
    user: { id: "u1", role: "administrator", capabilities: new Set(caps) },
    hooks: new HookEngine(),
    origin: { source: "api" },
  }) as unknown as ServiceContext

let platform: Platform | null = null
let dir = ""

async function openPlatform(): Promise<Platform> {
  dir = mkdtempSync(join(tmpdir(), "wa-workspace-"))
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

describe("AI agent workspace", () => {
  it("lists the latest active or draft definitions and pages with form or auth blocks", async () => {
    const db = await openPlatform()
    await ensureCoreContent(db.db)
    const ctx = context(db)
    const now = nowIso()
    await db.db.client.insert(definitions).values([
      {
        id: ulid(),
        pluginId: "contact-form",
        version: 1,
        status: "active",
        source: "user",
        createdAt: now,
        body: {
          id: "contact-form",
          name: "Contact Form",
          version: 1,
          collections: {},
          actions: { submit: { public: true, steps: [{ respond: { ok: true } }] } },
        },
      },
      {
        id: ulid(),
        pluginId: "contact-form",
        version: 2,
        status: "draft",
        source: "ai",
        createdAt: now,
        body: {
          id: "contact-form",
          name: "Contact Form v2",
          version: 2,
          collections: {},
          actions: { submit: { public: true, steps: [{ respond: { ok: true } }] } },
        },
      },
      {
        id: ulid(),
        pluginId: "appointment-request",
        version: 1,
        status: "active",
        source: "user",
        createdAt: now,
        body: {
          id: "appointment-request",
          name: "Appointment Request",
          version: 1,
          collections: {},
          actions: { submit: { access: "member", steps: [{ respond: { ok: true } }] } },
        },
      },
    ])
    const markdown = await createEntry(ctx, {
      collection: "pages",
      title: "Book",
      slug: "book",
      status: "draft",
      contentFormat: "markdown",
      content:
        'Book below.\n\n:::wa{type="core/form" definition="contact-form" action="submit"}\n:::\n',
    })
    const blocks = await createEntry(ctx, {
      collection: "pages",
      title: "Portal",
      slug: "portal",
      status: "draft",
      contentFormat: "blocks",
      content: [
        {
          _type: "core/form",
          _key: "form1",
          _version: 1,
          attrs: { definition: "appointment-request", action: "submit" },
        },
        { _type: "core/auth", _key: "auth1", _version: 1, attrs: { mode: "login" } },
      ],
    })
    await createEntry(ctx, {
      collection: "pages",
      title: "Plain",
      slug: "plain",
      status: "draft",
      contentFormat: "markdown",
      content: "Just text.",
    })

    const workspace = await agentWorkspace(ctx)
    expect(workspace.definitions).toEqual([
      {
        id: "appointment-request",
        name: "Appointment Request",
        version: 1,
        status: "active",
        access: "member",
      },
      {
        id: "contact-form",
        name: "Contact Form v2",
        version: 2,
        status: "draft",
        access: "public",
      },
    ])
    expect([...workspace.pages].sort((a, b) => a.slug.localeCompare(b.slug))).toEqual([
      {
        id: markdown.id,
        title: "Book",
        slug: "book",
        status: "draft",
        forms: ["contact-form"],
        auth: false,
      },
      {
        id: blocks.id,
        title: "Portal",
        slug: "portal",
        status: "draft",
        forms: ["appointment-request"],
        auth: true,
      },
    ])
  })
})
