<script lang="ts">
// Block editor island (docs/07 §4): top bar, inserter / list view, canvas, block inspector.
// It lives inside the entry form and hands the tree over as hidden `content` JSON.
import { createCoreRegistry } from "@wa/blocks"
import { createI18n } from "@wa/i18n"
import BlockList from "./canvas/BlockList.svelte"
import BlockToolbar from "./canvas/BlockToolbar.svelte"
import { type EditorContext, setEditorContext } from "./context.ts"
import Inspector from "./inspector/Inspector.svelte"
import Inserter from "./panels/Inserter.svelte"
import ListView from "./panels/ListView.svelte"
import { EditorState } from "./state/editor.svelte.ts"
import { issuesByKey, loadBlocks } from "./state/load.ts"
import TopBar from "./TopBar.svelte"

interface Props {
  /** Stored content, or the rejected submission after a failed save. */
  content: unknown
  /** Field errors from the failed save (`content.<path>` keys). */
  fields?: Record<string, string>
  locale: string
  previewUrl?: string | null
  published?: boolean
  canPublish?: boolean
}

let {
  content,
  fields = {},
  locale,
  previewUrl = null,
  published = false,
  canPublish = true,
}: Props = $props()

// The island mounts once per page load; its props never change afterwards.
// svelte-ignore state_referenced_locally
const { t } = createI18n(locale)
// svelte-ignore state_referenced_locally
const store = new EditorState(createCoreRegistry(), loadBlocks(content))
// svelte-ignore state_referenced_locally
const issues = issuesByKey(store.blocks, fields)
const general = issues.get("") ?? []
const rich = $state<EditorContext["rich"]>({ current: null, key: null, version: 0 })
let left = $state<"inserter" | "list" | null>(null)
/** The empty paragraph a slash command started from; the picked block replaces it. */
let replace = $state<string | null>(null)

function openInserter(key: string | null = null) {
  replace = key
  left = "inserter"
}

setEditorContext({ store, t, issues, rich, openInserter })

function pick(type: string) {
  if (replace && store.get(replace)) store.replaceWith(replace, type)
  else store.insert(type)
  replace = null
  left = null
}

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.matches("input, textarea, select") || false)

// Ctrl+Z / Ctrl+Shift+Z (and Ctrl+Y) walk the editor history; form fields keep their own undo.
function onkeydown(event: KeyboardEvent) {
  if (!(event.ctrlKey || event.metaKey) || typing(event.target)) return
  const key = event.key.toLowerCase()
  if (key === "z" || key === "y") {
    event.preventDefault()
    if (key === "y" || event.shiftKey) store.redo()
    else store.undo()
  }
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="flex flex-col rounded-md border border-border bg-card" data-block-editor {onkeydown}>
  <input type="hidden" name="content_format" value="blocks" />
  <input type="hidden" name="content" value={JSON.stringify(store.blocks)} />
  <TopBar {left} {previewUrl} {published} {canPublish} ontoggle={(panel) => (left = left === panel ? null : panel)} />
  <BlockToolbar />
  <div class="flex flex-wrap">
    {#if left}
      <aside class="w-full border-b border-border md:w-60 md:border-e md:border-b-0">
        {#if left === "inserter"}
          <Inserter onpick={pick} onclose={() => (left = null)} />
        {:else}
          <ListView />
        {/if}
      </aside>
    {/if}
    <div class="flex min-w-0 flex-1 basis-80 flex-col gap-4 p-6 leading-7" aria-label={t("Content")} role="region">
      {#each general as message}
        <p role="alert" class="text-admin text-destructive">{t(message)}</p>
      {/each}
      <BlockList blocks={store.blocks} />
    </div>
    <aside class="w-full border-t border-border md:w-64 md:border-s md:border-t-0">
      <Inspector />
    </aside>
  </div>
</div>
