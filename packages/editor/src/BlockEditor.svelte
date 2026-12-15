<script lang="ts">
// Block editor island (docs/07 §4): full-screen like the reference editor — header, inserter /
// list view, canvas with the title, settings sidebar and a breadcrumb footer.
// It lives inside the entry form and hands the tree over as hidden `content` JSON.
import { createCoreRegistry } from "@wa/blocks"
import { createI18n } from "@wa/i18n"
import type { Snippet } from "svelte"
import BlockList from "./canvas/BlockList.svelte"
import BlockToolbar from "./canvas/BlockToolbar.svelte"
import { Slash } from "./canvas/slash.svelte.ts"
import { type EditorContext, type LibraryImage, setEditorContext } from "./context.ts"
import Inserter from "./panels/Inserter.svelte"
import ListView from "./panels/ListView.svelte"
import ShortcutsDialog from "./panels/ShortcutsDialog.svelte"
import Sidebar from "./Sidebar.svelte"
import { EditorState } from "./state/editor.svelte.ts"
import { shortcutOf } from "./state/keys.ts"
import { issuesByKey, loadBlocks } from "./state/load.ts"
import { EditorPrefs } from "./state/prefs.svelte.ts"
import type { Place } from "./state/tree.ts"
import TopBar from "./TopBar.svelte"

interface Props {
  /** Stored content, or the rejected submission after a failed save. */
  content: unknown
  /** Field errors from the failed save (`content.<path>` keys). */
  fields?: Record<string, string>
  locale: string
  previewUrl?: string | null
  markdownHref?: string | null
  published?: boolean
  canPublish?: boolean
  /** The entry title; the canvas edits it as the form's `title` field. */
  title?: string
  /** Hide the editable title textarea (template canvases keep their title fixed). */
  hideTitle?: boolean
  /** Singular name of the entry type ("Post"), for the document bar and the sidebar tab. */
  entity?: string
  /** Where the header's back button leads (the entry list). */
  back?: string | null
  /** The entry's own fields (status, slug, terms…), rendered by the page as the Post tab. */
  post?: Snippet
  /** Recent library images for the inserter's Media tab. */
  images?: LibraryImage[]
}

let {
  content,
  fields = {},
  locale,
  previewUrl = null,
  markdownHref = null,
  published = false,
  canPublish = true,
  title: initialTitle = "",
  hideTitle = false,
  entity = "Post",
  back = null,
  post,
  images = [],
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
const slash = new Slash()
// svelte-ignore state_referenced_locally
let title = $state(initialTitle)
let left = $state<"inserter" | "list" | null>(null)
let sidebar = $state(true)
// svelte-ignore state_referenced_locally
let tab = $state<"post" | "block">(post ? "post" : "block")
/** Typing hides the block toolbar until the mouse moves, as in the reference editor. */
let typing = $state(false)
/** The empty paragraph (key) or the place between blocks the `+` started from. */
let target = $state<string | Place | null>(null)
let shortcuts = $state(false)
const prefs = new EditorPrefs()

function openInserter(at: string | Place | null = null) {
  target = at
  left = "inserter"
}

// svelte-ignore state_referenced_locally
setEditorContext({ store, t, issues, rich, openInserter, slash, images, prefs })

// Selecting a block shows its settings.
$effect(() => {
  if (store.selected) tab = "block"
})

function pick(type: string, attrs?: Record<string, unknown>) {
  if (typeof target === "string" && store.get(target)) store.replaceWith(target, type, attrs)
  else if (target && typeof target !== "string") store.insert(type, target, attrs)
  else store.insert(type, undefined, attrs)
  target = null
  left = null
}

const selected = $derived(store.get(store.selected))
const formField = (target: EventTarget | null) =>
  target instanceof HTMLElement && target.matches("input, textarea, select")

function onkeydown(event: KeyboardEvent) {
  const shortcut = shortcutOf(event)
  const key = store.selected
  if (!shortcut) {
    if (event.key === "Escape" && !event.defaultPrevented && key) {
      // Esc walks out of the block: to its parent, then to no selection.
      event.preventDefault()
      ;(document.activeElement as HTMLElement | null)?.blur()
      store.select(store.parentOf(key))
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) typing = true
    return
  }
  if (shortcut === "shortcuts") {
    event.preventDefault()
    shortcuts = true
    return
  }
  // Form fields keep their own undo; block commands need a selected block.
  if ((shortcut === "undo" || shortcut === "redo") && formField(event.target)) return
  if (shortcut !== "undo" && shortcut !== "redo" && !key) return
  event.preventDefault()
  if (shortcut === "undo") store.undo()
  else if (shortcut === "redo") store.redo()
  else if (!key) return
  else if (shortcut === "duplicate") store.duplicate(key)
  else if (shortcut === "remove") store.remove(key)
  else {
    const node = store.insertBeside(key, shortcut === "insertBefore" ? 0 : 1)
    if (node) store.focusKey = node._key
  }
}

function titleKeydown(event: KeyboardEvent) {
  if (event.key !== "Enter") return
  // Enter in the title moves on to the first block, adding a paragraph when the post is empty.
  event.preventDefault()
  const first = store.blocks[0] ?? store.insert("core/paragraph", { parent: null, index: 0 })
  store.select(first._key)
  store.focusKey = first._key
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="flex min-h-0 flex-1 flex-col bg-card text-wa-control" data-block-editor {onkeydown}>
  <input type="hidden" name="content_format" value="blocks" />
  <input type="hidden" name="content" value={JSON.stringify(store.blocks)} />
  <TopBar {left} {title} {entity} {back} {previewUrl} {markdownHref} {published} {canPublish} {sidebar}
    dirty={store.canUndo || title !== initialTitle}
    ontoggle={(panel) => (left = left === panel ? null : panel)}
    onsidebar={() => (sidebar = !sidebar)}
    {prefs} onshortcuts={() => (shortcuts = true)}
    tools={prefs.values.topToolbar && selected && slash.key !== selected._key ? tools : undefined} />
  {#snippet tools()}
    {#if selected}<BlockToolbar node={selected} docked />{/if}
  {/snippet}
  <div class="flex min-h-0 flex-1">
    {#if left}
      <aside class="w-[350px] shrink-0 border-e border-wa-nav-tab">
        {#if left === "inserter"}
          <Inserter onpick={pick} onclose={() => (left = null)} />
        {:else}
          <ListView onclose={() => (left = null)} />
        {/if}
      </aside>
    {/if}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="group/canvas min-w-0 flex-1 overflow-y-auto font-(family-name:--wa-font-body)" data-typing={typing || undefined} data-spotlight={prefs.values.spotlight || undefined} onmousemove={() => (typing = false)}>
      <div class="mx-auto flex max-w-[677px] flex-col gap-[30px] px-4 pt-16 pb-40">
        {#if !hideTitle}
          <textarea
            name="title"
            rows="1"
            aria-label={t("Add title")}
            placeholder={t("Add title")}
            class="field-sizing-content resize-none overflow-hidden bg-transparent p-0 text-[46px] leading-[51px] outline-none placeholder:text-wa-table-cell"
            bind:value={title}
            onkeydown={titleKeydown}
            onfocus={() => store.select(null)}
          ></textarea>
        {/if}
        <div class="flex flex-col gap-5 text-[21px] font-light leading-[1.4]" aria-label={t("Content")} role="region">
          {#each general as message}
            <p role="alert" class="font-sans text-admin text-destructive">{t(message)}</p>
          {/each}
          <BlockList blocks={store.blocks} />
        </div>
      </div>
    </div>
    <ShortcutsDialog bind:open={shortcuts} />
    <aside class="w-[281px] shrink-0 border-s border-wa-nav-tab {sidebar ? '' : 'hidden'}">
      <Sidebar bind:tab {entity} {post} onclose={() => (sidebar = false)} />
    </aside>
  </div>
  <nav aria-label={t("Block breadcrumb")} class="flex h-[33px] shrink-0 items-center gap-1 border-t border-wa-nav-tab px-6 text-admin">
    <span>{entity}</span>
    {#if selected}
      <span aria-hidden="true">›</span>
      <span>{t(store.registry.get(selected._type)?.title ?? selected._type)}</span>
    {/if}
  </nav>
</div>
