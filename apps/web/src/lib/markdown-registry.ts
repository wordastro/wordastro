// Block registry used by Markdown rendering (docs/21 §10): core blocks plus active template
// components and deployed components, so `:::wa{type="site/…"}` payloads validate and render.
import {
  type BlockRegistry,
  type ComponentBlockInfo,
  createCoreRegistry,
  registerComponentBlocks,
} from "@wa/blocks"

let provider: (() => Promise<ComponentBlockInfo[]>) | null = null

export function configureMarkdownComponents(
  next: (() => Promise<ComponentBlockInfo[]>) | null,
): void {
  provider = next
}

export async function markdownRegistry(): Promise<BlockRegistry> {
  const registry = createCoreRegistry()
  if (provider) {
    try {
      registerComponentBlocks(registry, await provider())
    } catch (error) {
      console.error("Markdown component registry failed", error)
    }
  }
  return registry
}
