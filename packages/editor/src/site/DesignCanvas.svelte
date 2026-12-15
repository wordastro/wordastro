<script lang="ts">
// Site editor canvas island (docs/09 §2.4), mounted inside the canvas iframe next to the
// Astro-rendered design. A click selects the text, image or section under it; text turns into
// TipTap in place. Left-panel items drop in here (or arrive by message for the keyboard path).
// Structural changes re-render the design on the server; the tree goes to the editor screen
// with every change.
import type { BlockNode, RichText as Text } from "@wa/blocks"
import { createCoreRegistry, newKey, registerComponentBlocks } from "@wa/blocks"
import { createI18n } from "@wa/i18n"
import { tick, untrack } from "svelte"
import { Slash } from "../canvas/slash.svelte.ts"
import {
  type ComponentCatalogItem,
  type EditorContext,
  type LibraryImage,
  setEditorContext,
} from "../context.ts"
import RichText from "../rich-text/RichText.svelte"
import { EditorState } from "../state/editor.svelte.ts"
import { shortcutOf } from "../state/keys.ts"
import { loadBlocks } from "../state/load.ts"
import { EditorPrefs } from "../state/prefs.svelte.ts"
import { cloneBlock, insertAt, locate, replaceBlock } from "../state/tree.ts"
import BlockContextMenu from "./BlockContextMenu.svelte"
import CanvasToolbar from "./CanvasToolbar.svelte"
import { blockAt, boxOf, DESIGN, elementOf, rerender, wrapperOf } from "./canvas-dom.ts"
import { type DropTarget, dragged, dropPlace, dropTarget, isInserterDrag } from "./canvas-drop.ts"
import { applyColor, applyPalette } from "./palette.ts"
import { type FromCanvas, received, send, TEXT_BLOCKS, type ToCanvas } from "./protocol.ts"
import { insertSection } from "./sections.ts"

interface Props {
  content: unknown
  locale: string
  /** The canvas route: a POST with a draft tree answers with its rendering. */
  canvasUrl: string
  images?: LibraryImage[]
  /** The sample pattern: "Reset" restores an image from the block with the same key. */
  pattern?: BlockNode[]
  components?: ComponentCatalogItem[]
}

let { content, locale, canvasUrl, images = [], pattern = [], components = [] }: Props = $props()

// svelte-ignore state_referenced_locally
const { t } = createI18n(locale)
// svelte-ignore state_referenced_locally
const registry = createCoreRegistry()
// svelte-ignore state_referenced_locally
registerComponentBlocks(
  registry,
  components.map((component) => ({
    name: component.name,
    title: component.label,
    description: component.description ?? undefined,
  })),
)
// svelte-ignore state_referenced_locally
const store = new EditorState(registry, loadBlocks(content))
const rich = $state<EditorContext["rich"]>({ current: null, key: null, version: 0 })
// svelte-ignore state_referenced_locally
const context: EditorContext = {
  store,
  t,
  issues: new Map(),
  rich,
  openInserter: () => {},
  slash: new Slash(),
  images,
  prefs: new EditorPrefs(),
}
setEditorContext(context)

/** Text blocks currently edited through TipTap, in place of their rendered markup. */
let active = $state<string[]>([])
/** Bumped on scroll, resize and re-render so the toolbar follows its block. */
let moved = $state(0)
let contextMenu = $state<{ key: string; x: number; y: number } | null>(null)
let dropping = $state<DropTarget | null>(null)
let shown = store.blocks
let inline = false
let rendering = 0

const parent = window.parent === window ? null : window.parent
const emit = (message: FromCanvas) => send(parent, message)

/** The top-level block holding `key`: sections move and delete as a whole. */
function sectionOf(key: string): string {
  let at = key
  for (let up = store.parentOf(at); up; up = store.parentOf(at)) at = up
  return at
}

function activate(key: string) {
  if (active.includes(key)) return
  const element = elementOf(key)
  if (!element) return
  element.replaceChildren()
  active = [...active, key]
  store.focusKey = key
}

/** Moves the TipTap mount into the rendered text element. */
const into = (key: string) => (node: HTMLElement) => {
  elementOf(key)?.append(node)
  return () => node.remove()
}

function onclick(event: MouseEvent) {
  if (!(event.target instanceof Element)) return
  if (event.target.closest("[role='toolbar'], [role='menu']")) return
  contextMenu = null
  if (!event.target.closest(DESIGN)) return
  if (event.target.closest("a")) event.preventDefault()
  const hit = blockAt(event.target)
  if (!hit) return store.select(null)
  const node = store.get(hit.key)
  if (node?.locked) {
    store.select(
      TEXT_BLOCKS.has(hit.type) || hit.type === "core/image" ? hit.key : sectionOf(hit.key),
    )
    return
  }
  if (TEXT_BLOCKS.has(hit.type)) activate(hit.key)
  store.select(
    TEXT_BLOCKS.has(hit.type) || hit.type === "core/image" ? hit.key : sectionOf(hit.key),
  )
}

function oncontextmenu(event: MouseEvent) {
  event.preventDefault()
  const target = event.target instanceof Element ? event.target : null
  if (!target || target.closest("[role='toolbar'], [role='menu']")) return
  const hit = blockAt(target)
  if (!hit) {
    store.select(null)
    contextMenu = null
    return
  }
  const key = TEXT_BLOCKS.has(hit.type) || hit.type === "core/image" ? hit.key : sectionOf(hit.key)
  store.select(key)
  contextMenu = {
    key,
    x: Math.max(8, Math.min(event.clientX, window.innerWidth - 256)),
    y: Math.max(8, Math.min(event.clientY, window.innerHeight - 376)),
  }
}

$effect(() => {
  const handler = (event: MouseEvent) => oncontextmenu(event)
  window.addEventListener("contextmenu", handler, true)
  return () => window.removeEventListener("contextmenu", handler, true)
})

function insertParagraphBeside(key: string, offset: 0 | 1) {
  const place = locate(store.blocks, key)
  if (!place || !store.accepts(place.parent, "core/paragraph")) return
  store.insert("core/paragraph", { parent: place.parent, index: place.index + offset })
}

function onkeydown(event: KeyboardEvent) {
  if (event.defaultPrevented) return
  const shortcut = shortcutOf(event)
  if (shortcut === "undo" || shortcut === "redo") {
    event.preventDefault()
    store[shortcut]()
  } else if (shortcut === "duplicate" && store.selected) {
    event.preventDefault()
    store.duplicate(store.selected)
  } else if (shortcut === "remove" && store.selected) {
    event.preventDefault()
    store.remove(store.selected)
  } else if (shortcut === "insertBefore" && store.selected) {
    event.preventDefault()
    insertParagraphBeside(store.selected, 0)
  } else if (shortcut === "insertAfter" && store.selected) {
    event.preventDefault()
    insertParagraphBeside(store.selected, 1)
  } else if (event.key === "Escape" && store.selected && !event.defaultPrevented) {
    if (contextMenu) {
      contextMenu = null
      return
    }
    ;(document.activeElement as HTMLElement | null)?.blur()
    const section = sectionOf(store.selected)
    store.select(section === store.selected ? null : section)
  }
}

function syncDecorations(blocks: BlockNode[]): void {
  for (const node of blocks) {
    const wrapper = wrapperOf(node._key)
    if (wrapper) {
      wrapper.hidden = Boolean(node.hidden)
      wrapper.toggleAttribute("data-wa-locked", Boolean(node.locked))
    }
    if (node.children?.length) syncDecorations(node.children)
    if (node.slots) for (const list of Object.values(node.slots)) syncDecorations(list)
  }
}

function textOfBlock(block: BlockNode): string {
  const rich = block.attrs.text as { spans?: { text?: string }[] } | undefined
  const own = rich?.spans
    ?.map((span) => span.text ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
  if (own) return own
  for (const child of block.children ?? []) {
    const found = textOfBlock(child)
    if (found) return found
  }
  return ""
}

async function createPatternFromSection(section: BlockNode): Promise<void> {
  const title = textOfBlock(section).slice(0, 80) || "Section"
  const response = await fetch("/wa-api/patterns", {
    method: "POST",
    headers: { "content-type": "application/json", "X-WA-Request": "1" },
    body: JSON.stringify({ title, synced: true, content: [$state.snapshot(section)] }),
  })
  if (!response.ok) return
  const body = (await response.json().catch(() => null)) as { data?: { id?: unknown } } | null
  const id = body?.data?.id
  if (typeof id !== "string") return
  const ref: BlockNode = { _type: "core/ref", _key: newKey(), _version: 1, attrs: { ref: id } }
  store.commit(replaceBlock(store.blocks, section._key, [ref]))
  store.select(ref._key)
}

function onmessage(event: MessageEvent) {
  const message = received<ToCanvas>(event)
  if (message?.wa === "palette") {
    const next = applyPalette(store.blocks, message.key, message.colors)
    if (next) store.commit(next)
    return
  }
  if (message?.wa === "color") {
    const next = applyColor(store.blocks, message.key, message.role, message.color)
    if (next) store.commit(next)
    return
  }
  if (message?.wa === "section") {
    const result = insertSection(
      store.blocks,
      message.template,
      message.targetKey,
      message.placement,
    )
    store.commit(result.blocks)
    if (result.insertedKey) store.select(result.insertedKey)
    return
  }
  if (message?.wa === "insert-section") {
    const target = store.selected ? sectionOf(store.selected) : null
    const result = insertSection(store.blocks, message.template, target, target ? "after" : "end")
    store.commit(result.blocks)
    if (result.insertedKey) store.select(result.insertedKey)
    return
  }
  if (message?.wa === "replace-blocks") {
    store.select(null)
    store.commit(message.blocks.map(cloneBlock))
    return
  }
  if (message?.wa === "attrs") {
    store.setAttrs(message.key, message.attrs)
    return
  }
  if (message?.wa === "insert-blocks") {
    const nodes = message.blocks.map(cloneBlock)
    if (!nodes.length) return
    const target = store.selected ? sectionOf(store.selected) : null
    const index = target ? store.blocks.findIndex((node) => node._key === target) : -1
    const place = { parent: null, index: index >= 0 ? index + 1 : store.blocks.length }
    store.commit(insertAt(store.blocks, place, nodes))
    store.select(nodes[0]?._key ?? null)
    return
  }
  if (message?.wa === "insert")
    store.insert(message.type, store.placeFor(message.type), message.attrs)
  else if (message?.wa !== "cmd") return
  else if (message.cmd === "deselect") store.select(null)
  else store[message.cmd]()
}

function ondragover(event: DragEvent) {
  if (!isInserterDrag(event)) return
  event.preventDefault()
  dropping = dropTarget(event)
}

function ondrop(event: DragEvent) {
  if (!isInserterDrag(event)) return
  event.preventDefault()
  const item = dragged(event)
  const target = dropTarget(event)
  dropping = null
  if (!item) return
  if ("section" in item) {
    const topKey = target ? sectionOf(target.key) : null
    const placement = target ? (target.before ? "before" : "after") : "end"
    const result = insertSection(store.blocks, item.section, topKey, placement)
    store.commit(result.blocks)
    if (result.insertedKey) store.select(result.insertedKey)
    return
  }
  if ("blocks" in item) {
    const nodes = item.blocks.map(cloneBlock)
    if (!nodes.length) return
    let place = { parent: null, index: store.blocks.length }
    if (target) {
      const topKey = sectionOf(target.key)
      const index = store.blocks.findIndex((node) => node._key === topKey)
      if (index >= 0) place = { parent: null, index: index + (target.before ? 0 : 1) }
    }
    store.commit(insertAt(store.blocks, place, nodes))
    store.select(nodes[0]?._key ?? null)
    return
  }
  store.insert(item.type, dropPlace(store, item.type, target), item.attrs)
}

async function refresh(blocks: BlockNode[]) {
  const mine = ++rendering
  active = []
  await tick()
  const done = await rerender(canvasUrl, blocks).catch(() => false)
  if (mine !== rendering || !done) return
  active = []
  syncDecorations(blocks)
  moved++
  // A new text block (dropped or inserted) opens for typing.
  const focus = store.get(store.focusKey)
  if (focus && TEXT_BLOCKS.has(focus._type)) {
    await tick()
    activate(focus._key)
  }
}

// Inline text edits keep their TipTap; anything else re-renders the design.
$effect(() => {
  const blocks = store.blocks
  untrack(() => {
    if (blocks === shown) {
      queueMicrotask(() => syncDecorations(blocks))
      return
    }
    shown = blocks
    if (inline) inline = false
    else void refresh(blocks)
  })
})

$effect(() => {
  const node = store.get(store.selected)
  emit({
    wa: "state",
    // Edited attrs can hold state proxies, which postMessage cannot clone.
    content: $state.snapshot(store.blocks) as BlockNode[],
    canUndo: store.canUndo,
    canRedo: store.canRedo,
    selected: node
      ? {
          key: node._key,
          type: node._type,
          title: node.name || t(store.registry.get(node._type)?.title ?? node._type),
          text:
            (node.attrs.text as Text | undefined)?.spans
              ?.map((span) => span.text ?? "")
              .join("")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 60) || null,
        }
      : null,
  })
})

const selected = $derived(store.get(store.selected))
const box = $derived.by(() => {
  void moved
  void rich.version
  void store.blocks
  return boxOf(elementOf(store.selected))
})

const textOf = (key: string) => store.get(key)?.attrs.text as Text | undefined
function edit(key: string, text: Text) {
  inline = true
  store.setAttrs(key, { text }, `text:${key}`)
}
// Enter breaks the line: the design's blocks only change through the AI panel.
const lineBreak = () => {
  rich.current?.commands.setHardBreak()
}
</script>

<svelte:window {onclick} {onkeydown} {onmessage} {ondragover} {ondrop} ondragleave={(event) => event.relatedTarget || (dropping = null)} onresize={() => {
    contextMenu = null
    moved++
  }} onscrollcapture={() => {
    contextMenu = null
    moved++
  }} />

{#if dropping}
  <div
    class="pointer-events-none fixed z-50 h-1 rounded-full bg-primary top-(--wa-top) start-(--wa-start) w-(--wa-width)"
    style:--wa-top="{dropping.before ? dropping.box.top - 2 : dropping.box.top + dropping.box.height - 2}px"
    style:--wa-start="{dropping.box.start}px"
    style:--wa-width="{dropping.box.width}px"
  ></div>
{/if}

{#each active as key (key)}
  <div class="contents" {@attach into(key)}>
    <RichText {key} value={textOf(key)} label={t("Text")} onchange={(text) => edit(key, text)} onenter={lineBreak} />
  </div>
{/each}

{#if selected && box}
  <div
    class="pointer-events-none fixed z-40 top-(--wa-top) start-(--wa-start) h-(--wa-height) w-(--wa-width) outline-2 -outline-offset-1 outline-primary"
    style:--wa-top="{box.top}px"
    style:--wa-start="{box.start}px"
    style:--wa-width="{box.width}px"
    style:--wa-height="{box.height}px"
  ></div>
  {#if !contextMenu}
    <CanvasToolbar
      node={selected}
      kind={TEXT_BLOCKS.has(selected._type) ? "text" : selected._type === "core/image" ? "image" : "section"}
      top={box.top >= 58 ? box.top - 58 : Math.max(box.top, 0) + 8}
      start={Math.max(box.start, 0)}
      {pattern}
      onedit={(url, alt) => emit({ wa: "edit-image", key: selected._key, url, alt })}
    />
  {/if}
{/if}
{#if contextMenu && store.get(contextMenu.key)}
  <BlockContextMenu
    node={store.get(contextMenu.key)!}
    x={contextMenu.x}
    y={contextMenu.y}
    onclose={() => (contextMenu = null)}
    oncreatepattern={(section) => void createPatternFromSection(section)}
  />
{/if}
