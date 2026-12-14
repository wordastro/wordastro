import { z } from "zod"
import { defineBlock } from "../define.ts"
import { richText } from "../rich-text.ts"

export default defineBlock({
  name: "core/paragraph",
  title: "Paragraph",
  category: "text",
  icon: "pilcrow",
  keywords: ["text"],
  version: 1,
  attrs: z.object({
    text: richText(),
    dropCap: z.boolean().optional(),
    direction: z.enum(["ltr", "rtl"]).optional(),
  }),
  supports: {
    color: true,
    typography: true,
    dimensions: true,
    border: true,
    align: true,
    anchor: true,
    className: true,
  },
  transforms: { to: ["core/heading", "core/list", "core/quote"], from: ["core/heading"] },
  example: { attrs: { text: { spans: [{ text: "Hello world" }] } } },
})
