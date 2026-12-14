import { z } from "zod"
import { defineBlock } from "../define.ts"
import { richText } from "../rich-text.ts"

export default defineBlock({
  name: "core/list-item",
  title: "List item",
  description: "An individual item within a list.",
  category: "text",
  icon: "list",
  version: 1,
  attrs: z.object({ text: richText() }),
  supports: { inserter: false, className: true },
  parent: ["core/list"],
  // A nested list sits inside its item.
  allowedBlocks: ["core/list"],
  example: { attrs: { text: { spans: [{ text: "One" }] } } },
})
