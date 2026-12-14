import { z } from "zod"
import { defineBlock } from "../define.ts"
import { richText } from "../rich-text.ts"

export default defineBlock({
  name: "core/paragraph",
  title: "Paragraph",
  description: "Start with the basic building block of all narrative.",
  category: "text",
  icon: "pilcrow",
  keywords: ["text"],
  version: 1,
  attrs: z.object({
    text: richText(),
    dropCap: z.boolean().optional(),
    direction: z.enum(["ltr", "rtl"]).optional(),
    textAlign: z.enum(["start", "center", "end"]).optional(),
    anchor: z
      .string()
      .regex(/^[a-z0-9-]+$/)
      .max(100)
      .optional(),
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
