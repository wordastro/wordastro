import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { applyFieldOverrides, defineFields } from "./index.ts"
import { extractSlots, parseFieldsSource, scanComponents } from "./scan.ts"

describe("@wa/components", () => {
  it("parses a sidecar defineFields object and applies overrides", () => {
    const overrides = parseFieldsSource(`
      import { defineFields } from "@wa/components"
      export default defineFields({
        title: { label: "Card title", required: true, default: "Hello" },
        badge: { type: "select", options: ["new", "sale"] },
      })
    `)
    const base = [{ name: "title", type: "string" as const, required: false }]
    expect(defineFields({ title: { label: "Card title" } }).title.label).toBe("Card title")
    expect(applyFieldOverrides(base, overrides)).toEqual([
      { name: "title", label: "Card title", required: true, type: "string", default: "Hello" },
      { name: "badge", type: "select", required: false, options: ["new", "sale"] },
    ])
  })

  it("scans .astro components, extracts Props and slots and merges sidecars", () => {
    const root = mkdtempSync(join(tmpdir(), "wa-components-"))
    const dir = join(root, "src/components")
    mkdirSync(join(dir, "cards"), { recursive: true })
    mkdirSync(join(dir, "admin"), { recursive: true })
    writeFileSync(
      join(dir, "cards/Card.astro"),
      `---
interface Props {
  title?: string
  highlighted?: boolean
}
const { title = "Hello" } = Astro.props
---
<section><h2>{title}</h2><slot name="footer" /><slot /></section>`,
    )
    writeFileSync(
      join(dir, "cards/Card.fields.ts"),
      `export default defineFields({ title: { label: "Heading" } })`,
    )
    writeFileSync(join(dir, "admin/Secret.astro"), "---\n---\n<div></div>")
    const components = scanComponents({ root })
    expect(components.map((component) => component.name)).toEqual(["site/Card"])
    expect(components[0]).toMatchObject({
      name: "site/Card",
      label: "Card",
      path: "src/components/cards/Card.astro",
      slots: ["footer", "default"],
    })
    expect(components[0]?.props).toEqual([
      { name: "title", required: false, type: "string", default: "Hello", label: "Heading" },
      { name: "highlighted", required: false, type: "boolean" },
    ])
    expect(extractSlots('<slot /><slot name="aside" />')).toEqual(["default", "aside"])
  })

  it("scans theme components with the theme namespace and folder group", () => {
    const root = mkdtempSync(join(tmpdir(), "wa-theme-components-"))
    const dir = join(root, "themes/demo/components")
    mkdirSync(join(dir, "cards"), { recursive: true })
    writeFileSync(join(dir, "cards/Note.astro"), "<aside><slot /></aside>")
    const components = scanComponents({ root, dir, namespace: "theme" })
    expect(components[0]).toMatchObject({ name: "theme/Note", label: "Note", group: "cards" })
  })
})
