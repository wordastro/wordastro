<script lang="ts">
// Right-click block menu matching the reference contextual menu: copy/cut/duplicate,
// add before/after, notes, style clipboard, group, lock, rename, hide, pattern, delete.
import { type BlockNode, newKey } from "@wa/blocks"
import { LayoutTemplate, Lock as LockIcon } from "@wa/icons/svelte"
import { tick } from "svelte"
import { getEditorContext } from "../context.ts"
import { cloneBlock, locate, replaceBlock } from "../state/tree.ts"
import { applyCopiedStyles, copyBlockStyles, hasCopiedStyles } from "./block-styles.ts"

interface Props {
  node: BlockNode
  x: number
  y: number
  onclose: () => void
  oncreatepattern: (section: BlockNode) => void
}

let { node, x, y, onclose, oncreatepattern }: Props = $props()
const { store, t } = getEditorContext()
let panel = $state<HTMLElement>()
let mode = $state<"menu" | "note" | "rename">("menu")
let value = $state("")
let field = $state<HTMLInputElement | HTMLTextAreaElement>()
const canPasteStyles = hasCopiedStyles()
const item =
  "flex h-8 w-full items-center justify-between gap-3 px-3 text-start text-admin text-wa-control hover:bg-primary hover:text-primary-foreground focus-visible:bg-primary focus-visible:text-primary-foreground focus-visible:outline-none disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-wa-control"
const shortcut = "font-sans text-admin-xs text-wa-table-cell"
const separator = "my-1 border-t border-wa-control"

$effect(() => {
  const onpointerdown = (event: PointerEvent) => {
    if (mode !== "menu") return
    if (event.target instanceof Node && panel?.contains(event.target)) return
    onclose()
  }
  const onkeydown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault()
      onclose()
    }
  }
  window.addEventListener("pointerdown", onpointerdown, true)
  window.addEventListener("keydown", onkeydown, true)
  return () => {
    window.removeEventListener("pointerdown", onpointerdown, true)
    window.removeEventListener("keydown", onkeydown, true)
  }
})

$effect(() => {
  if (mode === "menu") return
  void tick().then(() => field?.focus())
})

function sectionOf(node: BlockNode): BlockNode {
  let current = node
  let parent = store.parentOf(current._key)
  while (parent) {
    const next = store.get(parent)
    if (!next) break
    current = next
    parent = store.parentOf(current._key)
  }
  return current
}

function copy() {
  void navigator.clipboard?.writeText(JSON.stringify(node, null, 2)).catch(() => {})
}

function addBeside(offset: 0 | 1) {
  const place = locate(store.blocks, node._key)
  if (!place || !store.accepts(place.parent, "core/paragraph")) return
  store.insert("core/paragraph", { parent: place.parent, index: place.index + offset })
  onclose()
}

function groupBlock() {
  const group: BlockNode = {
    _type: "core/group",
    _key: newKey(),
    _version: 1,
    attrs: { tagName: "div" },
    className: "flex flex-col gap-4",
    children: [cloneBlock(node)],
  }
  store.commit(replaceBlock(store.blocks, node._key, [group]))
  store.select(group._key)
  onclose()
}

function toggleMeta(key: "locked" | "hidden") {
  store.update(node._key, (current) => ({ ...current, [key]: !current[key] }))
  onclose()
}

function saveMeta() {
  const text = value.trim()
  store.update(node._key, (current) => {
    const next = { ...current }
    if (mode === "note") {
      if (text) next.note = text
      else delete next.note
    } else {
      if (text) next.name = text
      else delete next.name
    }
    return next
  })
  onclose()
}
</script>

<div
  bind:this={panel}
  role="menu"
  aria-label={t("Block options")}
  data-slot="dropdown-menu-content"
  data-state="open"
  class="fixed top-(--wa-top) start-(--wa-start) z-[60] w-[248px] rounded-none bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10"
  style:--wa-top="{y}px"
  style:--wa-start="{x}px"
>
  {#if mode === "menu"}
    <div role="group" class="py-1">
      <button type="button" role="menuitem" class={item} onclick={() => { copy(); onclose() }}>
        <span>{t("Copy")}</span><kbd class={shortcut}>Ctrl+C</kbd>
      </button>
      <button type="button" role="menuitem" class={item} onclick={() => { copy(); store.remove(node._key); onclose() }}>
        <span>{t("Cut")}</span><kbd class={shortcut}>Ctrl+X</kbd>
      </button>
      <button type="button" role="menuitem" class={item} onclick={() => { store.duplicate(node._key); onclose() }}>
        <span>{t("Duplicate")}</span><kbd class={shortcut}>Ctrl+Shift+D</kbd>
      </button>
      <button type="button" role="menuitem" class={item} onclick={() => addBeside(0)}>
        <span>{t("Add before")}</span><kbd class={shortcut}>Ctrl+Alt+T</kbd>
      </button>
      <button type="button" role="menuitem" class={item} onclick={() => addBeside(1)}>
        <span>{t("Add after")}</span><kbd class={shortcut}>Ctrl+Alt+Y</kbd>
      </button>
      <button type="button" role="menuitem" class={item} onclick={() => { value = node.note ?? ""; mode = "note" }}>
        <span>{t("Add note")}</span><kbd class={shortcut}>Ctrl+Alt+M</kbd>
      </button>
    </div>
    <div role="group" class="border-t border-wa-control py-1">
      <button type="button" role="menuitem" class={item} onclick={() => { copyBlockStyles(node); onclose() }}>
        <span>{t("Copy styles")}</span>
      </button>
      <button type="button" role="menuitem" disabled={!canPasteStyles} class={item} onclick={() => { applyCopiedStyles(store, node._key); onclose() }}>
        <span>{t("Paste styles")}</span>
      </button>
    </div>
    <div role="group" class="border-t border-wa-control py-1">
      <button type="button" role="menuitem" class={item} onclick={groupBlock}>
        <span>{t("Group")}</span>
      </button>
      <button type="button" role="menuitem" class={item} onclick={() => toggleMeta("locked")}>
        <span>{node.locked ? t("Unlock") : t("Lock")}</span><LockIcon size={16} strokeWidth={1.5} />
      </button>
      <button type="button" role="menuitem" class={item} onclick={() => { value = node.name ?? ""; mode = "rename" }}>
        <span>{t("Rename")}</span><kbd class={shortcut}>Ctrl+Alt+R</kbd>
      </button>
      <button type="button" role="menuitem" class={item} onclick={() => toggleMeta("hidden")}>
        <span>{node.hidden ? t("Show") : t("Hide")}</span><kbd class={shortcut}>Ctrl+Shift+H</kbd>
      </button>
      <button type="button" role="menuitem" class={item} onclick={() => { oncreatepattern(sectionOf(node)); onclose() }}>
        <span>{t("Create pattern")}</span><LayoutTemplate size={16} strokeWidth={1.5} />
      </button>
      <button type="button" role="menuitem" disabled class={item} title={t("Not available in this editor")}>
        <span>{t("Edit as HTML")}</span>
      </button>
    </div>
    <div role="group" class="border-t border-wa-control py-1">
      <button type="button" role="menuitem" class={item} onclick={() => { store.remove(node._key); onclose() }}>
        <span>{t("Delete")}</span><kbd class={shortcut}>Shift+Alt+Z</kbd>
      </button>
    </div>
  {:else}
    <form
      class="flex flex-col gap-2 p-3"
      onsubmit={(event) => {
        event.preventDefault()
        saveMeta()
      }}
    >
      <label class="flex flex-col gap-1 text-admin">
        <span class="font-medium">{mode === "note" ? t("Note") : t("Name")}</span>
        {#if mode === "note"}
          <textarea bind:this={field} bind:value rows="3" class="w-full rounded-xs border border-input bg-card px-2 py-1 text-admin outline-none focus-visible:border-primary" />
        {:else}
          <input bind:this={field} bind:value class="h-8 w-full rounded-xs border border-input bg-card px-2 text-admin outline-none focus-visible:border-primary" />
        {/if}
      </label>
      <div class="flex items-center justify-end gap-2">
        <button type="button" class="h-8 rounded-xs border border-wa-control px-3 text-admin hover:text-primary" onclick={() => (mode = "menu")}>{t("Cancel")}</button>
        <button type="submit" class="h-8 rounded-xs bg-primary px-3 text-admin font-medium text-primary-foreground hover:bg-wa-primary-hover">{mode === "note" ? t("Save note") : t("Save")}</button>
      </div>
    </form>
  {/if}
</div>
