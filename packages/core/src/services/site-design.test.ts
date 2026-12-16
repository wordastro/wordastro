import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { migrate, nowIso, themeTemplates, ulid } from "@wa/db"
import type { Platform } from "@wa/platform"
import { node } from "@wa/platform/node"
import { afterEach, describe, expect, it } from "vitest"
import type { ServiceContext } from "./context.ts"
import {
  DESIGN_CAPABILITY,
  getSiteDesign,
  HOME_DESIGN_PATTERN,
  HOME_TEMPLATE_SLUG,
  publishedDesign,
  SITE_THEME,
} from "./site-design.ts"

let platform: Platform | null = null
let dir = ""

const context = (p: Platform): ServiceContext =>
  ({
    platform: p,
    user: { id: "u1", role: "administrator", capabilities: new Set([DESIGN_CAPABILITY]) },
    hooks: {},
    origin: { source: "api" },
  }) as unknown as ServiceContext

async function openPlatform(): Promise<Platform> {
  dir = mkdtempSync(join(tmpdir(), "wa-site-design-"))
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

describe("getSiteDesign", () => {
  it("validates the fallback pattern when no front-page row exists", async () => {
    const db = await openPlatform()
    const design = await getSiteDesign(context(db))
    expect(design.id).toBeNull()
    expect(design.revision).toBe(0)
    expect(design.content).toEqual(
      expect.arrayContaining([expect.objectContaining({ _type: "core/cover" })]),
    )
    const cover = design.content.find((block) => block._type === "core/cover")
    expect(cover?.attrs).toMatchObject({ tagName: "div" })
    expect(design.content.length).toBe(HOME_DESIGN_PATTERN.length)
  })

  it("treats a stored front-page row with empty content as no design", async () => {
    const db = await openPlatform()
    const now = nowIso()
    await db.db.client.insert(themeTemplates).values({
      id: ulid(),
      theme: SITE_THEME,
      slug: HOME_TEMPLATE_SLUG,
      title: "Homepage",
      content: [],
      status: "publish",
      source: "theme",
      createdAt: now,
      updatedAt: now,
    })
    const design = await getSiteDesign(context(db))
    expect(design.id).toBeNull()
    expect(design.revision).toBe(0)
    const cover = design.content.find((block) => block._type === "core/cover")
    expect(cover?.attrs).toMatchObject({ tagName: "div" })
    expect(await publishedDesign(db.db)).toBeNull()
  })
})
