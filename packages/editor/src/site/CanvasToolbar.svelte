<script lang="ts">
// The canvas's basic toolbar above the selected block (docs/09 AIB6, AIB8): text gets bold,
// italic and link; images get Edit with AI and Replace; sections move up/down, Replace (cover)
// and delete. Blocks are never added here: new sections come from the AI panel.
import { type BlockNode, newKey } from "@wa/blocks"
import {
  Bold,
  ChevronDown,
  ChevronUp,
  Copy,
  Image,
  Italic,
  Link,
  RotateCw,
  Share2,
  Trash2,
} from "@wa/icons/svelte"
import LinkField from "../canvas/LinkField.svelte"
import { getEditorContext } from "../context.ts"
import { blockIcon } from "../icons.ts"
import { cloneBlock, replaceBlock } from "../state/tree.ts"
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
let busy = $state(false)
const sectionNode = $derived.by(() => {
  if (kind === "section") return node
  let current = node
  let parentKey = store.parentOf(current._key)
  while (parentKey) {
    const parent = store.get(parentKey)
    if (!parent) break
    current = parent
    parentKey = store.parentOf(current._key)
  }
  return current
})
const overridable = $derived(
  node._type === "core/ref" &&
    Boolean(
      node.attrs.overrides &&
        typeof node.attrs.overrides === "object" &&
        Object.keys(node.attrs.overrides as Record<string, unknown>).length > 0,
    ),
)

function textOf(block: BlockNode): string {
  const rich = block.attrs.text as { spans?: { text?: string }[] } | undefined
  const own = rich?.spans
    ?.map((span) => span.text ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
  if (own) return own
  for (const child of block.children ?? []) {
    const found = textOf(child)
    if (found) return found
  }
  return ""
}

async function createSynced() {
  const top = sectionNode
  if (busy || !top) return
  busy = true
  try {
    const title = textOf(top).slice(0, 80) || "Section"
    const response = await fetch("/wa-api/patterns", {
      method: "POST",
      headers: { "content-type": "application/json", "X-WA-Request": "1" },
      body: JSON.stringify({ title, synced: true, content: [top] }),
    })
    if (!response.ok) return
    const body = (await response.json().catch(() => null)) as { data?: { id?: unknown } } | null
    const id = body?.data?.id
    if (typeof id !== "string") return
    const ref: BlockNode = { _type: "core/ref", _key: newKey(), _version: 1, attrs: { ref: id } }
    store.update(top._key, () => ref)
    store.select(ref._key)
  } finally {
    busy = false
  }
}

async function detachSynced() {
  const id = typeof node.attrs.ref === "string" ? node.attrs.ref : ""
  if (busy || !id) return
  busy = true
  try {
    const response = await fetch(`/wa-api/patterns/${encodeURIComponent(id)}`)
    if (!response.ok) return
    const body = (await response.json().catch(() => null)) as {
      data?: { content?: unknown }
    } | null
    if (!Array.isArray(body?.data?.content)) return
    const clones = (body.data.content as BlockNode[]).map(cloneBlock)
    if (!clones.length) return
    store.commit(replaceBlock(store.blocks, node._key, clones))
    store.select(clones[0]?._key ?? null)
  } finally {
    busy = false
  }
}

function resetOverrides() {
  store.update(
    node._key,
    (current) => {
      const { overrides: _removed, ...attrs } = current.attrs
      return { ...current, attrs }
    },
    `overrides:${node._key}`,
  )
}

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
    <div class={group}>
      <button type="button" aria-label={t("Create synced section")} title={t("Create synced section")} class={button} disabled={busy} onclick={createSynced}><Share2 size={20} /></button>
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
    <div class={group}>
      <button type="button" aria-label={t("Duplicate")} title={t("Duplicate")} class={button} onclick={() => store.duplicate(node._key)}><Copy size={20} /></button>
    </div>
    {#if node._type === "core/cover"}
      <div class={group}><ReplaceMenu {node} {pattern} /></div>
    {/if}
    <div class={group}>
      {#if node._type === "core/ref"}
        <button type="button" aria-label={t("Detach synced section")} title={t("Detach synced section")} class={button} disabled={busy} onclick={detachSynced}><Copy size={20} /></button>
        {#if overridable}
          <button type="button" aria-label={t("Reset overrides")} title={t("Reset overrides")} class={button} onclick={resetOverrides}><RotateCw size={20} /></button>
        {/if}
      {:else}
        <button type="button" aria-label={t("Create synced section")} title={t("Create synced section")} class={button} disabled={busy} onclick={createSynced}><Share2 size={20} /></button>
      {/if}
      <button type="button" aria-label={t("Delete")} class={button} onclick={() => store.remove(node._key)}><Trash2 size={20} strokeWidth={1.5} /></button>
    </div>
  {/if}
</div>
