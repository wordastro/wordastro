<script lang="ts">
// Block inserter (docs/07 §4.3): search over titles and keywords, grouped by category.
import type { BlockDefinition } from "@wa/blocks"
import Button from "@wa/ui/svelte/Button"
import { onMount } from "svelte"
import { FIELD, getEditorContext } from "../context.ts"
import { CATEGORIES } from "../labels.ts"

let { onpick, onclose }: { onpick: (type: string) => void; onclose: () => void } = $props()
const { store, t } = getEditorContext()
let query = $state("")
let search: HTMLInputElement

const visible = store.registry.list().filter((block) => block.supports?.inserter !== false)
const matches = (block: BlockDefinition, words: string) =>
  [block.name, block.title, t(block.title), ...(block.keywords ?? [])].some((text) =>
    text.toLocaleLowerCase().includes(words),
  )
const found = $derived(visible.filter((block) => matches(block, query.trim().toLocaleLowerCase())))
const groups = $derived(
  CATEGORIES.map((category) => ({
    ...category,
    blocks: found.filter((block) => block.category === category.id),
  })).filter((group) => group.blocks.length > 0),
)

onMount(() => search.focus())
</script>

<section aria-label={t("Block inserter")} class="flex flex-col gap-3 p-3">
  <input
    bind:this={search}
    bind:value={query}
    type="search"
    class={FIELD}
    aria-label={t("Search blocks")}
    placeholder={t("Search")}
    onkeydown={(event) => {
      // Enter picks the first match instead of submitting the entry form.
      if (event.key === "Enter") {
        event.preventDefault()
        if (found[0]) onpick(found[0].name)
      }
      if (event.key === "Escape") onclose()
    }}
  />
  {#each groups as group (group.id)}
    <div class="flex flex-col gap-1">
      <h3 class="text-admin-xs font-medium uppercase text-muted-foreground">{t(group.label)}</h3>
      <ul class="grid grid-cols-2 gap-1">
        {#each group.blocks as block (block.name)}
          <li>
            <Button type="button" variant="ghost" size="sm" class="w-full justify-start" onclick={() => onpick(block.name)}>
              {t(block.title)}
            </Button>
          </li>
        {/each}
      </ul>
    </div>
  {:else}
    <p class="text-admin text-muted-foreground">{t("No blocks found.")}</p>
  {/each}
</section>
