<script lang="ts">
// Header of the editor's side panels: the panel name as the one active tab, and a close button.
import { X } from "@wa/icons/svelte"
import { getEditorContext } from "../context.ts"

let { title, onclose }: { title: string; onclose: () => void } = $props()
const { t } = getEditorContext()
</script>

<div class="flex h-12 shrink-0 items-stretch justify-between border-b border-wa-nav-tab ps-4 pe-2 text-admin">
  <span class="flex items-center border-b-2 border-primary px-1 font-medium">{title}</span>
  <button type="button" aria-label={t("Close")} class="flex w-8 items-center justify-center hover:text-primary focus-visible:shadow-wa-focus" onclick={onclose}>
    <X size={24} strokeWidth={1.5} />
  </button>
</div>
