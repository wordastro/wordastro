// Edit components per block type (docs/07 §3); unknown types fall back to the missing card.
import type { BlockNode } from "@wa/blocks"
import type { Component } from "svelte"
import ComponentEdit from "./component/Edit.svelte"
import GroupEdit from "./group/Edit.svelte"
import HeadingEdit from "./heading/Edit.svelte"
import HtmlEdit from "./html/Edit.svelte"
import ImageEdit from "./image/Edit.svelte"
import ListEdit from "./list/Edit.svelte"
import ListItemEdit from "./list-item/Edit.svelte"
import MissingEdit from "./missing/Edit.svelte"
import NavigationEdit from "./navigation/Edit.svelte"
import ParagraphEdit from "./paragraph/Edit.svelte"
import QuoteEdit from "./quote/Edit.svelte"

type EditComponent = Component<{ node: BlockNode }>

export interface BlockEdit {
  component: EditComponent
  /** Attrs the block edits inline, left out of the generated inspector controls. */
  inline?: string[]
}

export const EDITS: Record<string, BlockEdit> = {
  "core/paragraph": { component: ParagraphEdit },
  "core/heading": { component: HeadingEdit },
  "core/navigation": { component: NavigationEdit },
  "core/list": { component: ListEdit },
  "core/list-item": { component: ListItemEdit },
  "core/quote": { component: QuoteEdit },
  "core/image": { component: ImageEdit, inline: ["url", "alt"] },
  "core/group": { component: GroupEdit },
  "core/cover": { component: GroupEdit },
  "core/html": { component: HtmlEdit, inline: ["content"] },
  "core/missing": { component: MissingEdit },
}

export const editFor = (type: string): BlockEdit =>
  EDITS[type] ??
  (/^(theme|site)\//.test(type) ? { component: ComponentEdit } : { component: MissingEdit })
