// Editor state (docs/07 §4.1): block tree, selection and undo/redo over immutable snapshots.
import type { BlockNode, BlockRegistry } from "@wa/blocks"
import { transformBlock } from "./transform.ts"
import {
  createBlock,
  duplicateBlock,
  findBlock,
  insertAt,
  locate,
  moveBlock,
  type Place,
  removeBlock,
  replaceBlock,
  type Tree,
  updateBlock,
} from "./tree.ts"

/** Typing in one block within this window is a single undo step (docs/07 §4.1). */
export const GROUP_MS = 500
const LIMIT = 200

export class EditorState {
  blocks = $state.raw<Tree>([])
  selected = $state<string | null>(null)
  /** A block whose rich text should take focus once mounted. */
  focusKey = $state<string | null>(null)
  /** Where the caret lands in `focusKey`: arrow keys moving down enter a block at its start. */
  focusAt = $state<"start" | "end">("end")
  /** The block being dragged by its toolbar handle. */
  dragging = $state<string | null>(null)
  past = $state.raw<Tree[]>([])
  future = $state.raw<Tree[]>([])
  #group: string | null = null
  #groupAt = 0

  constructor(
    readonly registry: BlockRegistry,
    blocks: Tree = [],
    readonly now: () => number = Date.now,
  ) {
    this.blocks = blocks
  }

  get canUndo() {
    return this.past.length > 0
  }
  get canRedo() {
    return this.future.length > 0
  }

  /** Applies `next`; calls with the same `group` inside GROUP_MS merge into one undo step. */
  commit(next: Tree, group: string | null = null) {
    if (next === this.blocks) return
    const at = this.now()
    const merge = group !== null && group === this.#group && at - this.#groupAt < GROUP_MS
    if (!merge) this.past = [...this.past, this.blocks].slice(-LIMIT)
    this.future = []
    this.blocks = next
    this.#group = group
    this.#groupAt = at
  }

  undo() {
    const previous = this.past.at(-1)
    if (!previous) return
    this.future = [this.blocks, ...this.future]
    this.past = this.past.slice(0, -1)
    this.blocks = previous
    this.#group = null
  }

  redo() {
    const [next, ...rest] = this.future
    if (!next) return
    this.past = [...this.past, this.blocks]
    this.future = rest
    this.blocks = next
    this.#group = null
  }

  get(key: string | null): BlockNode | null {
    return key ? findBlock(this.blocks, key) : null
  }

  select(key: string | null) {
    this.selected = key
  }

  /** Where a new `type` block goes: after the selection, climbing out of parents that refuse it. */
  placeFor(type: string, after: string | null = this.selected): Place {
    let key = after
    while (key) {
      const place = locate(this.blocks, key)
      if (!place) break
      if (this.accepts(place.parent, type)) return { ...place, index: place.index + 1 }
      key = place.parent
    }
    return { parent: null, index: this.blocks.length }
  }

  accepts(parent: string | null, type: string): boolean {
    const definition = this.registry.get(type)
    if (!definition) return false
    if (parent === null) return !definition.parent
    const container = this.registry.get(this.get(parent)?._type ?? "")
    const allowed = container?.allowedBlocks
    if (definition.parent && !definition.parent.includes(container?.name ?? "")) return false
    return allowed === "all" || Boolean(allowed?.includes(type))
  }

  /** Inserts a new `type` block (at `place`, or after the selection) and focuses it. */
  insert(
    type: string,
    place: Place = this.placeFor(type),
    attrs?: Record<string, unknown>,
  ): BlockNode {
    const node = this.#create(type, attrs)
    this.commit(insertAt(this.blocks, place, [node]))
    this.#focus(node)
    return node
  }

  /** A new paragraph right before (`0`) or after (`1`) `key`, when its parent accepts one. */
  insertBeside(key: string, offset: 0 | 1): BlockNode | null {
    const place = locate(this.blocks, key)
    if (!place || !this.accepts(place.parent, "core/paragraph")) return null
    return this.insert("core/paragraph", { ...place, index: place.index + offset })
  }

  /** The block that holds `key`, or `null` at the top level. */
  parentOf(key: string): string | null {
    return locate(this.blocks, key)?.parent ?? null
  }

  /** Swaps `key` (an empty paragraph after a slash command) for a new `type` block. */
  replaceWith(key: string, type: string, attrs?: Record<string, unknown>): BlockNode {
    const node = this.#create(type, attrs)
    this.commit(replaceBlock(this.blocks, key, [node]))
    this.#focus(node)
    return node
  }

  #create(type: string, attrs?: Record<string, unknown>): BlockNode {
    const node = createBlock(this.registry, type)
    return attrs ? { ...node, attrs: { ...node.attrs, ...attrs } } : node
  }

  #focus(node: BlockNode) {
    const target = node.children?.[0] ?? node
    this.selected = target._key
    this.focusKey = target._key
  }

  update(key: string, edit: (node: BlockNode) => BlockNode, group: string | null = null) {
    this.commit(updateBlock(this.blocks, key, edit), group)
  }

  setAttrs(key: string, attrs: Record<string, unknown>, group: string | null = null) {
    this.update(key, (node) => ({ ...node, attrs: { ...node.attrs, ...attrs } }), group)
  }

  remove(key: string) {
    const place = locate(this.blocks, key)
    this.commit(removeBlock(this.blocks, key))
    if (this.selected === key && place) {
      const siblings = place.parent === null ? this.blocks : this.get(place.parent)?.children
      this.selected = siblings?.[Math.max(0, place.index - 1)]?._key ?? place.parent
    }
  }

  /** Moves `key` by `delta` places among its siblings (movers, drag and drop). */
  move(key: string, delta: number) {
    this.commit(moveBlock(this.blocks, key, delta))
  }

  /** Drops `key` right before or after `target`, one of its siblings (drag and drop). */
  drop(key: string, target: string, after: boolean) {
    const from = locate(this.blocks, key)
    const to = locate(this.blocks, target)
    if (!from || !to || key === target || from.parent !== to.parent) return
    const index = to.index + (after ? 1 : 0) - (from.index < to.index ? 1 : 0)
    this.move(key, index - from.index)
  }

  duplicate(key: string) {
    const result = duplicateBlock(this.blocks, key)
    this.commit(result.blocks)
    if (result.key) this.selected = result.key
  }

  transform(key: string, to: string): boolean {
    const node = this.get(key)
    const out = node && transformBlock(this.registry, node, to)
    if (!out) return false
    this.commit(replaceBlock(this.blocks, key, out))
    return true
  }
}
