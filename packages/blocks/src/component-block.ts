// Registry definitions for template/compiled components (docs/21 §3–4): a catalog name such as
// `site/Price` accepts free-form attrs (field validation belongs to the component catalog) and can
// hold default/named slots.
import { z } from "zod"
import { type BlockDefinition, type BlockRegistry, defineBlock } from "./define.ts"

export interface ComponentBlockInfo {
  name: string
  title: string
  description?: string
}

export function defineComponentBlock(info: ComponentBlockInfo): BlockDefinition {
  return defineBlock({
    name: info.name,
    title: info.title,
    description: info.description,
    category: "theme",
    icon: "component",
    version: 1,
    attrs: z.record(z.string(), z.unknown()),
    supports: {
      color: true,
      typography: true,
      spacing: true,
      dimensions: true,
      border: true,
      shadow: true,
      layout: true,
      anchor: true,
      className: true,
    },
    allowedBlocks: "all",
  })
}

export function registerComponentBlocks(
  registry: BlockRegistry,
  components: readonly ComponentBlockInfo[],
): void {
  for (const component of components) {
    if (registry.get(component.name)) continue
    registry.register(defineComponentBlock(component))
  }
}
