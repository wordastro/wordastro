<script lang="ts">
// One block's inline text through TipTap (docs/07 §4.11); the stored value stays spans + markDefs.
import { Editor } from "@tiptap/core"
import type { RichText } from "@wa/blocks"
import { onMount } from "svelte"
import { getEditorContext } from "../context.ts"
import { fromProseMirror, type PmNode, toProseMirror } from "./convert.ts"
import { createExtensions } from "./extensions.ts"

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
  /** Called when the text becomes exactly "/" (slash command). */
  onslash?: () => void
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
  onslash,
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
    onTransaction: ({ editor: changed }) => {
      if (rich.current === changed) rich.version++
    },
    onUpdate: ({ editor: changed }) => {
      empty = changed.isEmpty
      last = fromProseMirror(changed.getJSON() as PmNode)
      onchange(last)
      if (changed.getText() === "/") onslash?.()
    },
  })
  empty = editor.isEmpty
  return () => {
    if (rich.current === editor) rich.current = null
    editor?.destroy()
  }
})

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
    editor.commands.focus("end")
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
