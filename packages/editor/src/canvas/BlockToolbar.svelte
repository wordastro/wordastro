<script lang="ts">
// Block toolbar (docs/07 §4.4), floating above the selected block as in the reference editor
// (or docked in the header with "Top toolbar"): block type (transforms), drag handle and movers |
// text alignment | text formats | options (duplicate, add, delete).
import type { BlockNode } from "@wa/blocks"
import {
  Bold,
  ChevronDown,
  ChevronUp,
  EllipsisVertical,
  GripVertical,
  Italic,
  Link,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
} from "@wa/icons/svelte"
import { getEditorContext } from "../context.ts"
import { blockIcon } from "../icons.ts"
import { fieldsOf } from "../inspector/fields.ts"
import { SHORTCUT_LABELS } from "../state/keys.ts"
import { transformTargets } from "../state/transform.ts"
import LinkField from "./LinkField.svelte"
import Menu, { type MenuItem } from "./Menu.svelte"

let { node, docked = false }: { node: BlockNode; docked?: boolean } = $props()
const { store, t, rich } = getEditorContext()
const definition = $derived(store.registry.get(node._type))
const title = $derived(t(definition?.title ?? node._type))
const targets = $derived(transformTargets(store.registry, node))
const formatting = $derived(Boolean(rich.current && rich.key === node._key))
let linking = $state(false)

const keep = (event: MouseEvent) => event.preventDefault()
// `rich.version` moves on every TipTap transaction, so pressed states follow the cursor.
const active = (mark: string) => rich.version >= 0 && Boolean(rich.current?.isActive(mark))
const toggle = (mark: "toggleBold" | "toggleItalic" | "toggleCode") =>
  rich.current?.chain().focus()[mark]().run()

const transforms = $derived<MenuItem[]>(
  targets.map((target) => {
    const to = store.registry.get(target)
    return {
      label: t(to?.title ?? target),
      icon: blockIcon(to?.icon),
      onselect: () => store.transform(node._key, target),
    }
  }),
)
const more = $derived<MenuItem[]>([
  { label: t("Inline code"), onselect: () => toggle("toggleCode") },
])
const options = $derived<MenuItem[]>([
  {
    label: t("Duplicate"),
    shortcut: SHORTCUT_LABELS.duplicate,
    onselect: () => store.duplicate(node._key),
  },
  {
    label: t("Add before"),
    shortcut: SHORTCUT_LABELS.insertBefore,
    onselect: () => store.insertBeside(node._key, 0),
  },
  {
    label: t("Add after"),
    shortcut: SHORTCUT_LABELS.insertAfter,
    onselect: () => store.insertBeside(node._key, 1),
  },
  {
    label: t("Delete"),
    shortcut: SHORTCUT_LABELS.remove,
    divided: true,
    onselect: () => store.remove(node._key),
  },
])
const aligns = $derived(
  definition && fieldsOf(definition).some((field) => field.key === "textAlign"),
)
const ALIGN_ICONS = { start: TextAlignStart, center: TextAlignCenter, end: TextAlignEnd }
const align = $derived((node.attrs.textAlign as keyof typeof ALIGN_ICONS | undefined) ?? "start")
const alignments = $derived<MenuItem[]>(
  [
    ["start", t("Align text start")],
    ["center", t("Align text center")],
    ["end", t("Align text end")],
  ].map(([value, label]) => ({
    label: label as string,
    icon: ALIGN_ICONS[value as keyof typeof ALIGN_ICONS],
    onselect: () =>
      store.setAttrs(node._key, {
        textAlign: value === "start" || value === align ? undefined : value,
      }),
  })),
)

function dragKey(event: KeyboardEvent) {
  // The handle moves the block with the arrow keys too, like the movers.
  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
  event.preventDefault()
  store.move(node._key, event.key === "ArrowUp" ? -1 : 1)
}
const BlockIcon = $derived(blockIcon(definition?.icon))
const button =
  "flex h-12 w-9 items-center justify-center text-wa-control hover:text-primary focus-visible:shadow-wa-focus aria-pressed:text-primary"
</script>

<div
  role="toolbar"
  aria-label={t("Block tools")}
  tabindex="-1"
  class="flex h-12 items-stretch bg-card font-sans text-admin {docked
    ? ''
    : 'absolute bottom-full start-0 z-20 mb-2.5 rounded-sm border border-wa-control group-data-[typing]/canvas:hidden'}"
>
  <div class="flex items-stretch border-e border-wa-control ps-1.5">
    {#if transforms.length}
      <Menu label={title} icon={BlockIcon} items={transforms} heading={t("Transform to")} class="w-9" />
    {:else}
      <span class="flex w-9 items-center justify-center text-wa-control" title={title}><BlockIcon size={24} strokeWidth={1.5} /></span>
    {/if}
    <button
      type="button"
      draggable="true"
      aria-label={t("Drag")}
      class="flex w-6 cursor-grab items-center justify-center hover:text-primary focus-visible:shadow-wa-focus"
      ondragstart={(event) => {
        store.dragging = node._key
        event.dataTransfer?.setData("text/plain", node._key)
        if (event.dataTransfer) event.dataTransfer.effectAllowed = "move"
      }}
      ondragend={() => (store.dragging = null)}
      onkeydown={dragKey}
    >
      <GripVertical size={18} strokeWidth={1.5} />
    </button>
    <div class="flex w-6 flex-col justify-center">
      <button type="button" aria-label={t("Move up")} class="flex h-4 items-center justify-center hover:text-primary focus-visible:shadow-wa-focus" onclick={() => store.move(node._key, -1)}>
        <ChevronUp size={18} />
      </button>
      <button type="button" aria-label={t("Move down")} class="flex h-4 items-center justify-center hover:text-primary focus-visible:shadow-wa-focus" onclick={() => store.move(node._key, 1)}>
        <ChevronDown size={18} />
      </button>
    </div>
  </div>
  {#if aligns}
    <div class="flex items-stretch border-e border-wa-control px-1.5">
      <Menu label={t("Align text")} icon={ALIGN_ICONS[align]} items={alignments} class="w-9" />
    </div>
  {/if}
  {#if formatting}
    <div class="flex items-stretch border-e border-wa-control px-1.5">
      <button type="button" aria-label={t("Bold")} aria-pressed={active("bold")} class={button} onmousedown={keep} onclick={() => toggle("toggleBold")}><Bold size={20} /></button>
      <button type="button" aria-label={t("Italic")} aria-pressed={active("italic")} class={button} onmousedown={keep} onclick={() => toggle("toggleItalic")}><Italic size={20} /></button>
      <button type="button" aria-label={t("Link")} aria-pressed={active("link") || linking} class={button} onmousedown={keep} onclick={() => (linking = !linking)}><Link size={20} /></button>
      <Menu label={t("More")} icon={ChevronDown} items={more} class="w-9" />
    </div>
  {/if}
  <div class="flex items-stretch px-1.5">
    <Menu label={t("Options")} icon={EllipsisVertical} items={options} class="w-9" />
  </div>
  {#if linking && formatting}
    <LinkField onclose={() => (linking = false)} />
  {/if}
</div>
