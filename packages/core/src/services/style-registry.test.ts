import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { migrate, styleRegistry } from "@wa/db"
import type { Platform } from "@wa/platform"
import { node } from "@wa/platform/node"
import { afterEach, describe, expect, it } from "vitest"
import { candidatesFor, syncStyleRegistry } from "./style-registry.ts"

let platform: Platform | null = null
let dir = ""

async function openPlatform(): Promise<Platform> {
  dir = mkdtempSync(join(tmpdir(), "wa-style-registry-"))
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

describe("candidatesFor", () => {
  it("collects sorted unique classes from block style and className", async () => {
    const blocks = [
      {
        _type: "core/paragraph",
        _key: "p1",
        style: { spacing: { padding: { all: "13px" } } },
        className: "gap-2 text-accent-1",
        children: [
          {
            _type: "core/paragraph",
            _key: "p2",
            style: { spacing: { padding: { all: "13px" } } },
            className: "gap-2",
          },
        ],
      },
    ]
    expect(await candidatesFor(blocks)).toEqual(["gap-2", "p-[13px]", "text-accent-1"])
  })

  it("reads :::wa payloads from Markdown like the render path", async () => {
    const md = [
      "# Plain heading",
      "",
      ':::wa{type="core/heading"}',
      "```json",
      JSON.stringify({
        attrs: { level: 2, text: { spans: [{ text: "Hi" }], markDefs: [] } },
        style: { spacing: { padding: { all: "13px" } } },
        className: "gap-2",
      }),
      "```",
      ":::",
      "",
    ].join("\n")
    expect(await candidatesFor(md, "markdown")).toEqual(["gap-2", "p-[13px]"])
  })

  it("returns nothing for invalid Markdown payloads and other formats", async () => {
    const bad = ':::wa{type="core/heading"}\n```json\n{bad\n```\n:::\n'
    expect(await candidatesFor(bad, "markdown")).toEqual([])
    expect(await candidatesFor("<div class='p-[13px]'></div>", "html")).toEqual([])
    expect(await candidatesFor(null, "blocks")).toEqual([])
  })
})

describe("syncStyleRegistry", () => {
  it("increments on add, decrements on remove and never drops below zero", async () => {
    const db = (await openPlatform()).db.client
    const run = async (before: string[], after: string[]) => {
      const statements = syncStyleRegistry(db, before, after)
      if (statements.length > 0)
        await (db as unknown as { batch(items: readonly unknown[]): Promise<unknown[]> }).batch(
          statements,
        )
    }
    const counts = async () =>
      Object.fromEntries(
        (await db.select().from(styleRegistry).orderBy(styleRegistry.candidate)).map((row) => [
          row.candidate,
          { firstSeen: row.firstSeen, refCount: row.refCount },
        ]),
      )

    await run([], ["p-[13px]", "gap-2"])
    const first = await counts()
    expect(first["p-[13px]"]?.refCount).toBe(1)
    expect(first["gap-2"]?.refCount).toBe(1)
    expect(first["p-[13px]"]?.firstSeen).toBeGreaterThan(0)

    await run([], ["p-[13px]"])
    let rows = await counts()
    expect(rows["p-[13px]"]?.refCount).toBe(2)
    expect(rows["gap-2"]?.refCount).toBe(1)

    await run(["p-[13px]", "gap-2"], ["p-[13px]"])
    rows = await counts()
    expect(rows["p-[13px]"]?.refCount).toBe(2)
    expect(rows["gap-2"]?.refCount).toBe(0)

    await run(["gap-2"], [])
    await run(["p-[13px]"], [])
    await run(["p-[13px]"], [])
    rows = await counts()
    expect(rows["gap-2"]?.refCount).toBe(0)
    expect(rows["p-[13px]"]?.refCount).toBe(0)
    expect(syncStyleRegistry(db, [], [])).toEqual([])
  })
})
