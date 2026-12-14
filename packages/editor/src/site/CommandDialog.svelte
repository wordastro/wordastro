<script lang="ts">
// The header's "Homepage ⌘K" command palette and the help dialog with the canvas shortcuts.

import type { WaI18n } from "@wa/i18n"
import { FIELD } from "../context.ts"
import { closeOnBackdrop } from "../dialog.ts"

interface Action {
  label: string
  disabled?: boolean
  run: () => void
}

interface Props {
  t: WaI18n["t"]
  mode: "commands" | "help" | null
  actions: Action[]
}

let { t, mode = $bindable(), actions }: Props = $props()
let dialog = $state<HTMLDialogElement>()
let query = $state("")
const found = $derived(
  actions.filter((action) => action.label.toLowerCase().includes(query.trim().toLowerCase())),
)
const SHORTCUTS = $derived([
  [t("Undo"), "Ctrl+Z"],
  [t("Redo"), "Ctrl+Shift+Z"],
  [t("Bold"), "Ctrl+B"],
  [t("Italic"), "Ctrl+I"],
  [t("Select the section"), "Esc"],
  [t("Command palette"), "Ctrl+K"],
])

$effect(() => {
  if (mode && !dialog?.open) {
    query = ""
    dialog?.showModal()
  } else if (!mode && dialog?.open) dialog.close()
})

function run(action: Action) {
  mode = null
  action.run()
}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog onclick={closeOnBackdrop}
  bind:this={dialog}
  aria-label={mode === "help" ? t("Keyboard shortcuts") : t("Command palette")}
  class="mx-auto mt-[15vh] w-[560px] max-w-[90vw] rounded-sm border border-wa-control bg-card p-0 text-admin text-wa-control backdrop:bg-black/40"
  onclose={() => (mode = null)}
>
  {#if mode === "help"}
    <div class="flex flex-col gap-4 p-6">
      <h2 class="text-[15px] font-semibold">{t("Keyboard shortcuts")}</h2>
      <dl class="grid grid-cols-[1fr_auto] gap-x-6 gap-y-3">
        {#each SHORTCUTS as [label, keys]}
          <dt>{label}</dt>
          <dd><kbd class="font-sans text-wa-table-cell">{keys}</kbd></dd>
        {/each}
      </dl>
      <button type="button" class="self-end font-medium text-primary" onclick={() => (mode = null)}>{t("Close")}</button>
    </div>
  {:else if mode}
    <!-- svelte-ignore a11y_autofocus -->
    <input class="{FIELD} h-12 rounded-none border-0 border-b px-4" aria-label={t("Search commands")} placeholder={t("Search commands")} autofocus bind:value={query}
      onkeydown={(event) => event.key === "Enter" && found[0] && !found[0].disabled && run(found[0])} />
    <ul class="flex flex-col p-2">
      {#each found as action}
        <li><button type="button" disabled={action.disabled} class="flex h-10 w-full items-center rounded-xs px-3 text-start hover:bg-background hover:text-primary disabled:text-wa-table-cell" onclick={() => run(action)}>{action.label}</button></li>
      {:else}
        <li class="px-3 py-2 text-wa-table-cell">{t("No results found.")}</li>
      {/each}
    </ul>
  {/if}
</dialog>
