<script lang="ts">
// A Block tab panel laid out like the reference: `open` panels show their controls under a
// header with a reset menu, `add` panels start folded behind a "+", `fold` toggles with a chevron.
import { ChevronDown, ChevronUp, EllipsisVertical, Minus, Plus } from "@wa/icons/svelte"
import type { Snippet } from "svelte"
import Menu from "../canvas/Menu.svelte"
import { getEditorContext } from "../context.ts"

interface Props {
  title: string
  mode?: "open" | "add" | "fold"
  /** Clears the panel's values ("Reset all" in the header menu). */
  onreset?: () => void
  children: Snippet
}

let { title, mode = "open", onreset, children }: Props = $props()
const { t } = getEditorContext()
// svelte-ignore state_referenced_locally
let open = $state(mode === "open")
const id = $props.id()
const toggle =
  "flex size-6 items-center justify-center rounded-xs hover:text-primary focus-visible:shadow-wa-focus"
</script>

<section aria-labelledby="{id}-title" class="border-b border-wa-nav-tab">
  {#if mode === "fold"}
    <h3 id="{id}-title">
      <button
        type="button"
        aria-expanded={open}
        class="flex h-[47px] w-full items-center justify-between px-4 text-start font-semibold hover:text-primary focus-visible:shadow-wa-focus"
        onclick={() => (open = !open)}
      >
        {title}
        {#if open}<ChevronUp size={24} strokeWidth={1.5} />{:else}<ChevronDown size={24} strokeWidth={1.5} />{/if}
      </button>
    </h3>
  {:else}
    <div class="flex items-center justify-between px-4 {mode === 'add' && !open ? 'h-[47px]' : 'h-6 mt-3'}">
      <h3 id="{id}-title" class="font-semibold">{title}</h3>
      {#if mode === "add"}
        <button type="button" aria-label={t(open ? "Hide {name}" : "Show {name}", { name: title })} aria-expanded={open} class={toggle} onclick={() => (open = !open)}>
          {#if open}<Minus size={24} strokeWidth={1.5} />{:else}<Plus size={24} strokeWidth={1.5} />{/if}
        </button>
      {:else if onreset}
        <div class="flex h-6 items-center">
          <Menu label={t("{name} options", { name: title })} icon={EllipsisVertical} items={[{ label: t("Reset all"), onselect: onreset }]} end class="h-6 w-6" />
        </div>
      {/if}
    </div>
  {/if}
  {#if open}
    <div class="flex flex-col gap-4 p-4 {mode === 'fold' ? 'pt-0' : 'pt-3'}">{@render children()}</div>
  {/if}
</section>
