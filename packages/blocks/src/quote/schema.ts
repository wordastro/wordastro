import { z } from "zod"
import { defineBlock } from "../define.ts"
import { richText } from "../rich-text.ts"

export default defineBlock({
  name: "core/quote",
  title: "Quote",
  description: "Give quoted text visual emphasis.",
  category: "text",
  icon: "quote",
  keywords: ["blockquote"],
  version: 1,
  attrs: z.object({ citation: richText().optional() }),
  supports: {
    color: true,
    typography: true,
    dimensions: true,
    border: true,
    anchor: true,
    className: true,
  },
  allowedBlocks: "all",
  transforms: { to: ["core/paragraph", "core/heading"], from: ["core/paragraph", "core/heading"] },
  example: {
    attrs: { citation: { spans: [{ text: "Someone" }] } },
    children: [
      {
        _type: "core/paragraph",
        _key: "para1",
        _version: 1,
        attrs: { text: { spans: [{ text: "Quoted", marks: [] }], markDefs: [] } },
      },
    ],
  },
})
