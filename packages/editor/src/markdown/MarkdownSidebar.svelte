<script lang="ts">
// Entry settings sidebar for the Markdown editor: the entry's own fields (Post tab, rendered by
// the page) and a close button; the block inspector is not part of this editor.

import { createI18n } from "@wa/i18n"
import { X } from "@wa/icons/svelte"
import type { Snippet } from "svelte"

interface Props {
  locale: string
  entity: string
  post?: Snippet
  onclose: () => void
}

let { locale, entity, post, onclose }: Props = $props()
const { t } = createI18n(locale)
const tabClass =
  "-mb-px flex items-center border-b-2 border-transparent px-4 hover:text-primary aria-selected:border-primary aria-selected:font-medium focus-visible:shadow-wa-focus"
</script>

<div class="flex h-full flex-col text-admin">
  <div role="tablist" aria-label={t("Settings")} class="flex h-[47px] shrink-0 items-stretch border-b border-wa-nav-tab pe-2">
    <button type="button" role="tab" aria-selected="true" class={tabClass}>{entity}</button>
    <span class="flex-1"></span>
    <button type="button" aria-label={t("Close Settings")} class="flex w-8 items-center justify-center hover:text-primary focus-visible:shadow-wa-focus" onclick={onclose}>
      <X size={24} strokeWidth={1.5} />
    </button>
  </div>
  <div class="min-h-0 flex-1 overflow-y-auto">
    {#if post}
      <div role="tabpanel">{@render post()}</div>
    {/if}
  </div>
</div>
