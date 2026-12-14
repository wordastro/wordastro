<script lang="ts">
// One block's inline text through TipTap (docs/07 §4.11); the stored value stays spans + markDefs.
import { Editor } from "@tiptap/core"
import type { RichText } from "@wa/blocks"
import { onMount, untrack } from "svelte"
import { getEditorContext } from "../context.ts"
import { fromProseMirror, type PmNode, toProseMirror } from "./convert.ts"
import { createExtensions } from "./extensions.ts"
import { neighbourText } from "./navigate.ts"

interface Props {
  /** Owning block key: focus requests and the toolbar's format buttons target it. */
  key: string
  value: RichText | undefined
  onchange: (value: RichText) => void
  label: string
  placeholder?: string
  class?: string
  onenter?: () => void
  onbackspaceempty?: () => void
  /** The plain text after every change (the slash menu follows it). */
  ontext?: (text: string) => void
  /** Sees keys first; returning true swallows the key (slash menu navigation). */
  onkey?: (event: KeyboardEvent) => boolean
}

let {
  key,
  value,
  onchange,
  label,
  placeholder = "",
  class: klass = "",
  onenter,
  onbackspaceempty,
  ontext,
  onkey,
}: Props = $props()

const { store, rich } = getEditorContext()
let element: HTMLDivElement
let editor: Editor | undefined
let last: RichText | undefined
let empty = $state(true)

onMount(() => {
  last = value
  editor = new Editor({
    element,
    extensions: createExtensions({
      onEnter: () => {
        if (!onenter) return false
        onenter()
        return true
      },
      onBackspaceEmpty: () => {
        if (!onbackspaceempty) return false
        onbackspaceempty()
        return true
      },
    }),
    content: toProseMirror(value),
    editorProps: {
      handleKeyDown: (view, event) => {
        if (onkey?.(event)) return true
        // Arrow keys at the edge of the text move into the previous / next text block.
        const rtl = getComputedStyle(view.dom).direction === "rtl"
        const step = neighbourText(event, rtl)
        if (!step || !view.state.selection.empty || !view.endOfTextblock(step.edge)) return false
        const next = neighbourKey(step.delta)
        if (!next) return false
        store.focusAt = step.delta < 0 ? "end" : "start"
        store.focusKey = next
        return true
      },
      attributes: {
        role: "textbox",
        "aria-label": label,
        "data-block-text": key,
        class: `min-h-6 outline-none focus-visible:outline-none ${klass}`,
      },
    },
    onFocus: ({ editor: focused }) => {
      rich.current = focused
      rich.key = key
      store.select(key)
    },
    // Removing a focused block blurs it inside Svelte's block effect, where tracked writes throw.
    onTransaction: ({ editor: changed }) =>
      untrack(() => {
        if (rich.current === changed) rich.version++
      }),
    onUpdate: ({ editor: changed }) => {
      empty = changed.isEmpty
      last = fromProseMirror(changed.getJSON() as PmNode)
      onchange(last)
      ontext?.(changed.getText())
    },
  })
  empty = editor.isEmpty
  return () => {
    // Teardown also runs inside the block effect (see onTransaction).
    untrack(() => {
      if (rich.current === editor) rich.current = null
    })
    editor?.destroy()
  }
})

/** The rich text before (`-1`) or after (`1`) this one, in canvas order. */
function neighbourKey(delta: -1 | 1): string | null {
  const root = element.closest("[data-block-editor]") ?? document
  const keys = [...root.querySelectorAll<HTMLElement>("[data-block-text]")].map(
    (node) => node.dataset.blockText ?? "",
  )
  return keys[keys.indexOf(key) + delta] ?? null
}

// Undo/redo and transforms hand in a different value: load it without echoing a change.
$effect(() => {
  if (editor && value !== last) {
    last = value
    editor.commands.setContent(toProseMirror(value), { emitUpdate: false })
    empty = editor.isEmpty
  }
})

$effect(() => {
  if (editor && store.focusKey === key) {
    store.focusKey = null
    editor.commands.focus(store.focusAt)
    store.focusAt = "end"
    // TipTap focuses on the next frame; focus now so the next keystroke already lands here.
    editor.view.focus()
  }
})
</script>

<div class="relative">
  {#if empty && placeholder}
    <span class="pointer-events-none absolute start-0 top-0 text-muted-foreground" aria-hidden="true">{placeholder}</span>
  {/if}
  <div bind:this={element}></div>
</div>
