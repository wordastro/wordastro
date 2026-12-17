import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { signPreviewToken } from "@wa/core"
import { migrate, nowIso, options, widgetAreas, widgets } from "@wa/db"
import type { Platform } from "@wa/platform"
import { node } from "@wa/platform/node"
import { afterEach, describe, expect, it } from "vitest"
import { getWidgetArea, hasWidgets, tagWidgetArea } from "./widgets"

let platform: Platform | null = null
let dir = ""

async function openPlatform(): Promise<Platform> {
  dir = mkdtempSync(join(tmpdir(), "wa-widgets-"))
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

const block = (text: string) => ({
  _type: "core/paragraph",
  _key: text,
  _version: 1,
  attrs: { text: { spans: [{ text }] } },
})

async function addArea(db: Platform["db"], name: string) {
  const now = nowIso()
  await db.client.insert(widgetAreas).values({
    name,
    label: name,
    description: null,
    theme: null,
    sortOrder: 0,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  })
}

async function addWidget(
  db: Platform["db"],
  input: { id: string; area: string; sortOrder: number; text: string; title?: string },
) {
  const now = nowIso()
  await db.client.insert(widgets).values({
    id: input.id,
    area: input.area,
    sortOrder: input.sortOrder,
    kind: "blocks",
    title: input.title ?? null,
    content: block(input.text),
    menuName: null,
    componentId: null,
    props: null,
    updatedBy: null,
    createdAt: now,
    updatedAt: now,
  })
}

afterEach(async () => {
  await platform?.dispose?.()
  platform = null
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = ""
})

describe("getWidgetArea", () => {
  it("returns an empty area with no widgets", async () => {
    const p = await openPlatform()
    await addArea(p.db, "sidebar")
    const area = await getWidgetArea("sidebar", p.db)
    expect(area).toMatchObject({ name: "sidebar", widgets: [] })
    expect(await hasWidgets("sidebar", p.db)).toBe(false)
  })

  it("returns widgets ordered by sortOrder", async () => {
    const p = await openPlatform()
    await addArea(p.db, "sidebar")
    await addWidget(p.db, { id: "w2", area: "sidebar", sortOrder: 2, text: "Second" })
    await addWidget(p.db, { id: "w1", area: "sidebar", sortOrder: 0, text: "First", title: "Hi" })
    const area = await getWidgetArea("sidebar", p.db)
    expect(area?.widgets.map((widget) => widget.id)).toEqual(["w1", "w2"])
    expect(area?.widgets[0]).toMatchObject({
      title: "Hi",
      content: expect.objectContaining({ _type: "core/paragraph" }),
    })
    expect(await hasWidgets("sidebar", p.db)).toBe(true)
  })

  it("never returns the _inactive area or unknown areas", async () => {
    const p = await openPlatform()
    await addArea(p.db, "_inactive")
    await addWidget(p.db, { id: "w1", area: "_inactive", sortOrder: 0, text: "Hidden" })
    expect(await getWidgetArea("_inactive", p.db)).toBeNull()
    expect(await hasWidgets("_inactive", p.db)).toBe(false)
    expect(await getWidgetArea("missing", p.db)).toBeNull()
  })

  it("returns unsaved preview widgets only for a valid preview token", async () => {
    const p = await openPlatform()
    await addArea(p.db, "sidebar")
    await addWidget(p.db, { id: "w1", area: "sidebar", sortOrder: 0, text: "Saved" })
    const token = await signPreviewToken(p, "widgets-preview:user1", 900)
    await p.db.client.insert(options).values({
      key: "wa:widgets_preview:user1",
      value: {
        areas: { sidebar: [block("Unsaved")] },
        exp: Math.floor(Date.now() / 1000) + 900,
      },
      autoload: false,
    })
    const preview = await getWidgetArea("sidebar", p.db, { previewToken: token, platform: p })
    expect(preview?.widgets).toHaveLength(1)
    expect(preview?.widgets[0]?.content).toMatchObject({
      attrs: { text: { spans: [{ text: "Unsaved" }] } },
    })
    const invalid = await getWidgetArea("sidebar", p.db, {
      previewToken: "not-a-token",
      platform: p,
    })
    expect(invalid?.widgets.map((widget) => widget.id)).toEqual(["w1"])
  })

  it("adds the widget area cache tag", () => {
    expect(tagWidgetArea(undefined, "sidebar")).toEqual(["wa:widgets:sidebar"])
    expect(tagWidgetArea(["wa:options"], "sidebar")).toEqual(["wa:options", "wa:widgets:sidebar"])
  })
})
