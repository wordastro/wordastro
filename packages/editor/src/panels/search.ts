// Block search shared by the inserter panel and the slash menu: titles, names and keywords.
import type { BlockDefinition, BlockRegistry } from "@wa/blocks"

export function searchBlocks(
  registry: BlockRegistry,
  t: (text: string) => string,
  query: string,
  accepts: (type: string) => boolean = () => true,
): BlockDefinition[] {
  const words = query.trim().toLocaleLowerCase()
  return registry
    .list()
    .filter((block) => block.supports?.inserter !== false && accepts(block.name))
    .filter((block) =>
      [block.name, block.title, t(block.title), ...(block.keywords ?? [])].some((text) =>
        text.toLocaleLowerCase().includes(words),
      ),
    )
}
