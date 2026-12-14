// TipTap extensions for one block's inline text (docs/07 §4.11) and the block-level keymap.
import { type AnyExtension, Extension } from "@tiptap/core"
import Bold from "@tiptap/extension-bold"
import Code from "@tiptap/extension-code"
import Document from "@tiptap/extension-document"
import HardBreak from "@tiptap/extension-hard-break"
import Italic from "@tiptap/extension-italic"
import Link from "@tiptap/extension-link"
import Paragraph from "@tiptap/extension-paragraph"
import Strike from "@tiptap/extension-strike"
import Subscript from "@tiptap/extension-subscript"
import Superscript from "@tiptap/extension-superscript"
import Text from "@tiptap/extension-text"
import Underline from "@tiptap/extension-underline"
import { isSafeHref } from "@wa/blocks"

/** The markDef `_key` rides on the link mark so a round trip keeps it. */
const KeyedLink = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      key: { default: null, rendered: false },
    }
  },
}).configure({
  autolink: false,
  openOnClick: false,
  linkOnPaste: false,
  HTMLAttributes: { target: null, rel: null },
  isAllowedUri: (url) => isSafeHref(url),
})

export interface KeymapHandlers {
  /** Enter at the block level (new block); returning false keeps TipTap's default. */
  onEnter?: () => boolean
  /** Backspace in an empty block. */
  onBackspaceEmpty?: () => boolean
}

function keymap(handlers: KeymapHandlers) {
  return Extension.create({
    name: "waBlockKeymap",
    addKeyboardShortcuts() {
      return {
        Enter: () => handlers.onEnter?.() ?? false,
        Backspace: ({ editor }) => (editor.isEmpty && handlers.onBackspaceEmpty?.()) || false,
      }
    },
  })
}

export function createExtensions(handlers: KeymapHandlers = {}): AnyExtension[] {
  return [
    Document,
    Paragraph,
    Text,
    HardBreak,
    Bold,
    Italic,
    Code,
    Underline,
    Strike,
    Subscript,
    Superscript,
    KeyedLink,
    keymap(handlers),
  ]
}
