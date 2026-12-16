// Renders a validated `:::wa` block tree with the site renderer. Kept out of the markdown config
// module so `astro.config.mjs` can import that module without loading `.astro` components.
import { type BlockNode, resolveBindings } from "@wa/blocks"

/** HTML of one `:::wa` payload, rendered server-side like a normal block entry. */
export async function renderBlocks(
  blocks: readonly BlockNode[],
  data: Record<string, unknown> = {},
): Promise<string> {
  if (blocks.length === 0) return ""
  const bound = resolveBindings(blocks, { entry: data })
  const [{ default: Blocks }, { experimental_AstroContainer: AstroContainer }] = await Promise.all([
    import("@wa/blocks/Blocks.astro"),
    import("astro/container"),
  ])
  const container = await AstroContainer.create()
  const returnPath = typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/"
  return container.renderToString(Blocks, { props: { blocks: bound, returnPath } })
}
