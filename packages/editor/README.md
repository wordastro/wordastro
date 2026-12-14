# packages/editor

Svelte 5 editors in one island package:

- `BlockEditor.svelte` (docs/07 §4): the full block editor (top bar, inserter, list view, canvas,
  block toolbar, inspector). Inline rich text runs on `@tiptap/core` and is stored as `@wa/blocks`
  spans + markDefs. Used by the site editor.
- `MarkdownEditor.svelte`: the post/page entry editor. Title + Markdown textarea with a basic
  toolbar and a server-rendered preview; the body posts as a `content` Markdown string.

The admin entry screen mounts `MarkdownEditor.svelte` inside the entry form. The block editor
lives in the site editor (docs/20).
