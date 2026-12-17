<script lang="ts">
// Right settings panel (docs/18 §3.3–3.4): Widget Areas info and the block inspector, with the
// Widget Areas | Block tabs and Close Settings as in the reference.
import { getEditorContext } from "@wa/editor/context.ts"
import Inspector from "@wa/editor/inspector/Inspector.svelte"
import { LayoutTemplate, X } from "@wa/icons/svelte"

interface Props {
  tab: "areas" | "block"
  ontab: (tab: "areas" | "block") => void
  onclose: () => void
  onpreview: () => void
}

let { tab, ontab, onclose, onpreview }: Props = $props()
const { t } = getEditorContext()
const tabClass =
  "-mb-px flex items-center border-b-2 border-transparent px-4 hover:text-primary aria-selected:border-primary aria-selected:font-medium focus-visible:shadow-wa-focus"
</script>

<div class="flex h-full flex-col text-admin">
  <div
    role="tablist"
    aria-label={t("Settings")}
    class="flex h-[47px] shrink-0 items-stretch border-b border-wa-nav-tab pe-2"
  >
    <button
      type="button"
      role="tab"
      aria-selected={tab === "areas"}
      class={tabClass}
      onclick={() => ontab("areas")}
    >
      {t("Widget Areas")}
    </button>
    <button
      type="button"
      role="tab"
      aria-selected={tab === "block"}
      class={tabClass}
      onclick={() => ontab("block")}
    >
      {t("Block")}
    </button>
    <span class="flex-1"></span>
    <button
      type="button"
      aria-label={t("Close Settings")}
      class="flex w-8 items-center justify-center hover:text-primary focus-visible:shadow-wa-focus"
      onclick={onclose}
    >
      <X size={24} strokeWidth={1.5} />
    </button>
  </div>
  <div class="min-h-0 flex-1 overflow-y-auto">
    {#if tab === "areas"}
      <div role="tabpanel" class="flex flex-col gap-3 p-4">
        <div class="flex items-start gap-3">
          <LayoutTemplate size={18} strokeWidth={1.5} aria-hidden="true" class="mt-0.5 shrink-0" />
          <p class="leading-5 text-wa-table-cell">
            {t("Widget Areas are global parts in your site's layout that can accept blocks. These vary by theme, but are typically parts like your Sidebar or Footer.")}
          </p>
        </div>
        <button
          type="button"
          class="w-fit text-admin text-primary underline-offset-4 hover:underline focus-visible:shadow-wa-focus"
          onclick={onpreview}
        >{t("Manage with live preview")}</button>
      </div>
    {:else}
      <div role="tabpanel"><Inspector /></div>
    {/if}
  </div>
</div>
