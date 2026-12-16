<script lang="ts">
// One widget area card on the grey canvas: collapsible heading, full-width Add block button and
// the area's block list. Each area has its own EditorState (a root list) exposed through a context
// override, so the shared block components edit this area only.

import type { Place } from "@wa/editor"
import BlockList from "@wa/editor/canvas/BlockList.svelte"
import { getEditorContext, setEditorContext } from "@wa/editor/context.ts"
import type { EditorState } from "@wa/editor/state/editor.svelte.ts"
import { ChevronDown, ChevronUp, Plus } from "@wa/icons/svelte"
import type { WidgetAreaData } from "./types"

type AreaMeta = Pick<WidgetAreaData, "name" | "label" | "description" | "width">

interface Props {
  area: AreaMeta
  store: EditorState
  expanded: boolean
  onselectarea: (name: string) => void
  onselect: (name: string, key: string) => void
  onheader: (name: string) => void
  onopen: (name: string, at?: string | Place | null) => void
}

let { area, store, expanded, onselectarea, onselect, onheader, onopen }: Props = $props()
const parent = getEditorContext()
const { t } = parent
setEditorContext({
  ...parent,
  store,
  openInserter: (at) => onopen(area.name, at ?? null),
})

$effect(() => {
  if (store.selected) onselect(area.name, store.selected)
})

const WIDTH: Record<string, string> = {
  xs: "max-w-xs",
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
  full: "max-w-none",
}
</script>

<section
  role="region"
  aria-label={t(area.label)}
  data-widget-area={area.name}
  class="mx-auto w-full max-w-[700px] rounded-md border border-wa-nav-tab bg-card text-wa-control"
  onfocusin={() => onselectarea(area.name)}
  onpointerdown={() => onselectarea(area.name)}
>
  <button
    type="button"
    aria-expanded={expanded}
    class="flex h-[72px] w-full items-center justify-between gap-2 px-4 text-start focus-visible:shadow-wa-focus {area.name === '_inactive' ? 'text-wa-table-cell' : ''}"
    onclick={() => onheader(area.name)}
  >
    <span class="text-admin-lg font-semibold">{t(area.label)}</span>
    {#if expanded}
      <ChevronUp size={20} strokeWidth={1.5} aria-hidden="true" />
    {:else}
      <ChevronDown size={20} strokeWidth={1.5} aria-hidden="true" />
    {/if}
  </button>
  {#if expanded}
    <div class="flex flex-col gap-4 px-4 pb-4">
      <button
        type="button"
        aria-label={t("Add block")}
        class="flex h-10 w-full items-center justify-center rounded-xs border border-wa-control text-wa-control hover:text-primary focus-visible:shadow-wa-focus"
        onclick={() => onopen(area.name, { parent: null, index: store.blocks.length })}
      >
        <Plus size={20} strokeWidth={1.5} aria-hidden="true" />
      </button>
      {#if store.blocks.length > 0}
        <div
          class="mx-auto w-full {WIDTH[area.width] ?? 'max-w-sm'} font-(family-name:--wa-font-body)"
          data-widget-area-blocks
        >
          <BlockList blocks={store.blocks} />
        </div>
      {/if}
    </div>
  {/if}
</section>
