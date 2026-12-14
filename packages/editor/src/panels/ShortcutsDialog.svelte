<script lang="ts">
// "Keyboard shortcuts" from the header's Options menu (Shift+Alt+H): the keys the editor handles.

import { X } from "@wa/icons/svelte"
import { getEditorContext } from "../context.ts"
import { closeOnBackdrop } from "../dialog.ts"
import { SHORTCUT_LABELS } from "../state/keys.ts"

let { open = $bindable() }: { open: boolean } = $props()
const { t } = getEditorContext()
let dialog = $state<HTMLDialogElement>()

$effect(() => {
  if (open && !dialog?.open) dialog?.showModal()
  else if (!open && dialog?.open) dialog.close()
})

const sections = $derived([
  {
    title: t("Global shortcuts"),
    keys: [
      [t("Display these keyboard shortcuts."), SHORTCUT_LABELS.shortcuts],
      [t("Undo your last changes."), SHORTCUT_LABELS.undo],
      [t("Redo your last undo."), SHORTCUT_LABELS.redo],
    ],
  },
  {
    title: t("Selection shortcuts"),
    keys: [
      [t("Duplicate the selected block(s)."), SHORTCUT_LABELS.duplicate],
      [t("Remove the selected block(s)."), SHORTCUT_LABELS.remove],
      [t("Insert a new block before the selected block(s)."), SHORTCUT_LABELS.insertBefore],
      [t("Insert a new block after the selected block(s)."), SHORTCUT_LABELS.insertAfter],
      [t("Clear selection."), "Escape"],
    ],
  },
  {
    title: t("Text formatting"),
    keys: [
      [t("Make the selected text bold."), "Ctrl+B"],
      [t("Make the selected text italic."), "Ctrl+I"],
    ],
  },
])
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog onclick={closeOnBackdrop}
  bind:this={dialog}
  aria-labelledby="editor-shortcuts-title"
  class="m-auto w-full max-w-[600px] bg-card p-8 text-admin text-wa-control shadow-lg backdrop:bg-black/35"
  onclose={() => (open = false)}
>
  <div class="mb-6 flex items-center justify-between">
    <h2 id="editor-shortcuts-title" class="text-admin-lg font-semibold">{t("Keyboard shortcuts")}</h2>
    <button type="button" aria-label={t("Close")} class="flex size-8 items-center justify-center hover:text-primary focus-visible:shadow-wa-focus" onclick={() => (open = false)}>
      <X size={24} strokeWidth={1.5} />
    </button>
  </div>
  {#each sections as section}
    <section class="mb-6">
      <h3 class="mb-2 font-semibold">{section.title}</h3>
      <dl class="flex flex-col">
        {#each section.keys as [label, keys]}
          <div class="flex items-center justify-between border-t border-wa-nav-tab py-2.5">
            <dt>{label}</dt>
            <dd><kbd class="rounded-xs bg-background px-1.5 py-0.5 font-sans">{keys}</kbd></dd>
          </div>
        {/each}
      </dl>
    </section>
  {/each}
</dialog>
