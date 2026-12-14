<script lang="ts">
// Settings sidebar (docs/07 §4.6): the entry's own fields (Post tab, rendered by the page) and the
// selected block's settings. Both stay mounted so the page's native form fields always submit.
import { X } from "@wa/icons/svelte"
import type { Snippet } from "svelte"
import { getEditorContext } from "./context.ts"
import Inspector from "./inspector/Inspector.svelte"

interface Props {
  tab: "post" | "block"
  entity: string
  post?: Snippet
  onclose: () => void
}

let { tab = $bindable(), entity, post, onclose }: Props = $props()
const { t } = getEditorContext()
const tabClass =
  "-mb-px flex items-center border-b-2 border-transparent px-4 hover:text-primary aria-selected:border-primary aria-selected:font-medium focus-visible:shadow-wa-focus"
</script>

<div class="flex h-full flex-col text-admin">
  <div role="tablist" aria-label={t("Settings")} class="flex h-[47px] shrink-0 items-stretch border-b border-wa-nav-tab pe-2">
    {#if post}
      <button type="button" role="tab" aria-selected={tab === "post"} class={tabClass} onclick={() => (tab = "post")}>{entity}</button>
    {/if}
    <button type="button" role="tab" aria-selected={tab === "block" || !post} class={tabClass} onclick={() => (tab = "block")}>{t("Block")}</button>
    <span class="flex-1"></span>
    <button type="button" aria-label={t("Close Settings")} class="flex w-8 items-center justify-center hover:text-primary focus-visible:shadow-wa-focus" onclick={onclose}>
      <X size={24} strokeWidth={1.5} />
    </button>
  </div>
  <div class="min-h-0 flex-1 overflow-y-auto">
    {#if post}
      <div role="tabpanel" class={tab === "post" ? "" : "hidden"}>{@render post()}</div>
    {/if}
    <div role="tabpanel" class={tab === "block" || !post ? "" : "hidden"}><Inspector /></div>
  </div>
</div>
