# packages/editor

Svelte 5 block editor island (docs/07 §4): top bar, inserter, list view, canvas, block toolbar and
inspector. Inline rich text runs on `@tiptap/core` and is stored as `@wa/blocks` spans + markDefs.

The admin entry screen mounts `BlockEditor.svelte` inside the entry form; the tree goes out as a
hidden `content` JSON field and is validated by the entry services.
