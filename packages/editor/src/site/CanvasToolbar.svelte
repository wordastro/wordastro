<script lang="ts">
// The canvas's basic toolbar above the selected block (docs/09 AIB6, AIB8): text gets bold,
// italic and link; images get Edit with AI and Replace; sections move up/down, Replace (cover)
// and delete. Blocks are never added here: new sections come from the AI panel.
import type { BlockNode } from "@wa/blocks"
import { Bold, ChevronDown, ChevronUp, Image, Italic, Link, Trash2 } from "@wa/icons/svelte"
import LinkField from "../canvas/LinkField.svelte"
import { getEditorContext } from "../context.ts"
import { blockIcon } from "../icons.ts"
import ReplaceMenu from "./ReplaceMenu.svelte"

interface Props {
  node: BlockNode
  kind: "text" | "image" | "section"
  /** Viewport position of the toolbar (px). */
  top: number
  start: number
  pattern: BlockNode[]
  onedit: (url: string, alt: string) => void
}

let { node, kind, top, start, pattern, onedit }: Props = $props()
const { store, t, rich } = getEditorContext()
const definition = $derived(store.registry.get(node._type))
const BlockIcon = $derived(blockIcon(definition?.icon))
let linking = $state(false)

const keep = (event: MouseEvent) => event.preventDefault()
// `rich.version` moves on every TipTap transaction, so pressed states follow the cursor.
const active = (mark: string) =>
  rich.version >= 0 && rich.key === node._key && Boolean(rich.current?.isActive(mark))
const toggle = (mark: "toggleBold" | "toggleItalic") => {
  if (rich.key === node._key) rich.current?.chain().focus()[mark]().run()
}
const group = "flex items-stretch border-e border-wa-control px-1.5 last:border-e-0"
const button =
  "flex h-12 min-w-9 items-center justify-center px-1 text-wa-control hover:text-primary focus-visible:shadow-wa-focus aria-pressed:text-primary disabled:text-wa-table-cell"
</script>

<div
  role="toolbar"
  aria-label={t("Block tools")}
  tabindex="-1"
  class="fixed z-50 top-(--wa-top) start-(--wa-start) flex h-12 items-stretch rounded-sm border border-wa-control bg-card font-sans text-admin text-wa-control"
  style:--wa-top="{top}px"
  style:--wa-start="{start}px"
>
  {#if kind === "text"}
    <div class={group}>
      <span class="flex w-9 items-center justify-center" title={t(definition?.title ?? node._type)}><BlockIcon size={24} strokeWidth={1.5} /></span>
    </div>
    <div class={group}>
      <button type="button" aria-label={t("Bold")} aria-pressed={active("bold")} class={button} onmousedown={keep} onclick={() => toggle("toggleBold")}><Bold size={20} /></button>
      <button type="button" aria-label={t("Italic")} aria-pressed={active("italic")} class={button} onmousedown={keep} onclick={() => toggle("toggleItalic")}><Italic size={20} /></button>
      <button type="button" aria-label={t("Link")} aria-pressed={active("link") || linking} disabled={rich.key !== node._key} class={button} onmousedown={keep} onclick={() => (linking = !linking)}><Link size={20} /></button>
    </div>
    {#if linking && rich.key === node._key}
      <LinkField onclose={() => (linking = false)} />
    {/if}
  {:else if kind === "image"}
    <div class={group}>
      <span class="flex w-9 items-center justify-center" title={t("Image")}><Image size={24} strokeWidth={1.5} /></span>
    </div>
    <div class={group}>
      <button type="button" class="{button} px-3" onclick={() => onedit(String(node.attrs.url ?? ""), String(node.attrs.alt ?? ""))}>{t("Edit with AI")}</button>
    </div>
    <div class={group}><ReplaceMenu {node} {pattern} /></div>
  {:else}
    <div class={group}>
      <span class="flex w-9 items-center justify-center" title={t(definition?.title ?? node._type)}><BlockIcon size={24} strokeWidth={1.5} /></span>
      <div class="flex w-6 flex-col justify-center">
        <button type="button" aria-label={t("Move up")} class="flex h-4 items-center justify-center hover:text-primary focus-visible:shadow-wa-focus" onclick={() => store.move(node._key, -1)}><ChevronUp size={18} /></button>
        <button type="button" aria-label={t("Move down")} class="flex h-4 items-center justify-center hover:text-primary focus-visible:shadow-wa-focus" onclick={() => store.move(node._key, 1)}><ChevronDown size={18} /></button>
      </div>
    </div>
    {#if node._type === "core/cover"}
      <div class={group}><ReplaceMenu {node} {pattern} /></div>
    {/if}
    <div class={group}>
      <button type="button" aria-label={t("Delete")} class={button} onclick={() => store.remove(node._key)}><Trash2 size={20} strokeWidth={1.5} /></button>
    </div>
  {/if}
</div>
