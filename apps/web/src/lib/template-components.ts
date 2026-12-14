// Template component renderer injected into `@wa/blocks` (docs/21 §4): loads the active versioned
// documents from the database, renders them with the runtime interpreter and adds their immutable
// island/script asset tags from `/_wa/c/<name>@<hash>/…`.

import { islandAssetPath, renderTemplate, scriptAssetPath } from "@wa/component-template"
import type { ActiveComponent } from "@wa/core"

const escapeAttr = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

function assetTags(component: ActiveComponent): string {
  const base = `/_wa/c/${component.name}@${component.hash}`
  return component.document.assets
    .map((asset, index) => {
      if (asset.kind === "island") {
        return `<script type="module" src="${base}/${islandAssetPath(asset.name)}"></script>`
      }
      if (asset.kind === "script") {
        if (asset.code) return `<script src="${base}/${scriptAssetPath(index)}"></script>`
        if (asset.src?.startsWith("/")) return `<script src="${escapeAttr(asset.src)}"></script>`
      }
      return ""
    })
    .join("")
}

export function createTemplateComponentRenderer(components: readonly ActiveComponent[]) {
  const byName = new Map(components.map((component) => [component.name, component]))
  const render = (
    type: string,
    props: Record<string, unknown>,
    slots: Record<string, string>,
  ): string | null => {
    const component = byName.get(type)
    if (!component) return null
    const resolve = (name: string) => {
      const nested = byName.get(name)
      if (!nested) return undefined
      return (nestedProps: Record<string, unknown>, nestedSlots: Record<string, string>) =>
        assetTags(nested) + renderTemplate(nested.document, nestedProps, nestedSlots, resolve)
    }
    return assetTags(component) + renderTemplate(component.document, props, slots, resolve)
  }
  return render
}
