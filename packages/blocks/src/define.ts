// `defineBlock` (docs/07 §3) and the block registry.
import type { z } from "zod"
import type { BlockNode } from "./document.ts"

export type BlockCategory = "text" | "media" | "design" | "widgets" | "theme" | "embeds"

/** Which style panels and features a block offers (docs/07 §4.6, docs/08). */
export interface BlockSupports {
  color?: boolean | { text?: boolean; background?: boolean; link?: boolean; gradient?: boolean }
  typography?: boolean
  spacing?: boolean | { margin?: boolean; padding?: boolean; blockGap?: boolean }
  dimensions?: boolean
  border?: boolean
  shadow?: boolean
  layout?: boolean
  anchor?: boolean
  className?: boolean
  align?: boolean | ("wide" | "full" | "left" | "center" | "right")[]
  /** `false` hides the block from the inserter (it can still be stored). */
  inserter?: boolean
}

export type Attrs = Record<string, unknown>

export interface BlockDefinition<A extends z.ZodType<Attrs> = z.ZodType<Attrs>> {
  /** `<namespace>/<name>`. */
  name: string
  title: string
  /** One sentence for the inserter preview and the settings sidebar's block card. */
  description?: string
  category: BlockCategory
  icon?: string
  keywords?: string[]
  /** Current schema version; stored blocks with a lower `_version` go through `migrate`. */
  version: number
  attrs: A
  supports?: BlockSupports
  transforms?: { to?: string[]; from?: string[] }
  /** Allowed parent block types; when set, the block cannot sit at the top level. */
  parent?: string[]
  /** Allowed child block types; `"all"` accepts any. Unset means the block takes no children. */
  allowedBlocks?: string[] | "all"
  /** Upgrades attrs stored at `fromVersion` to the current `version`. */
  migrate?: (fromVersion: number, attrs: Attrs) => Attrs
  example?: { attrs?: z.input<A>; children?: BlockNode[] }
}

const NAME = /^[a-z0-9-]+\/[A-Za-z][A-Za-z0-9-]*$/

export function defineBlock<A extends z.ZodType<Attrs>>(
  definition: BlockDefinition<A>,
): BlockDefinition<A> {
  if (!NAME.test(definition.name)) throw new Error(`Invalid block name "${definition.name}"`)
  if (!Number.isInteger(definition.version) || definition.version < 1) {
    throw new Error(`Block "${definition.name}" needs an integer version >= 1`)
  }
  if (definition.version > 1 && !definition.migrate) {
    throw new Error(
      `Block "${definition.name}" is at version ${definition.version} without migrate`,
    )
  }
  return definition
}

export interface BlockRegistry {
  register(definition: BlockDefinition): void
  get(name: string): BlockDefinition | undefined
  list(category?: BlockCategory): BlockDefinition[]
}

export function createRegistry(definitions: BlockDefinition[] = []): BlockRegistry {
  const blocks = new Map<string, BlockDefinition>()
  const registry: BlockRegistry = {
    register(definition) {
      if (blocks.has(definition.name)) {
        throw new Error(`Block "${definition.name}" is already registered`)
      }
      blocks.set(definition.name, definition)
    },
    get: (name) => blocks.get(name),
    list: (category) =>
      [...blocks.values()].filter((block) => !category || block.category === category),
  }
  for (const definition of definitions) registry.register(definition)
  return registry
}
