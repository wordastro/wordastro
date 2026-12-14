import { z } from "zod"
import { defineBlock } from "../define.ts"
import { richText } from "../rich-text.ts"

export default defineBlock({
  name: "core/heading",
  title: "Heading",
  description:
    "Introduce new sections and organize content to help visitors (and search engines) understand the structure of your content.",
  category: "text",
  icon: "heading",
  keywords: ["title", "h2"],
  version: 1,
  attrs: z.object({
    level: z.number().int().min(1).max(6).default(2),
    text: richText(),
    textAlign: z.enum(["start", "center", "end"]).optional(),
    anchor: z
      .string()
      .regex(/^[a-z0-9-]+$/)
      .max(100)
      .optional(),
  }),
  supports: {
    color: { text: true, background: true, link: true, gradient: true },
    typography: true,
    spacing: { margin: true, padding: true },
    border: false,
    anchor: true,
    className: true,
    align: ["wide", "full"],
  },
  transforms: { to: ["core/paragraph", "core/list", "core/quote"], from: ["core/paragraph"] },
  example: { attrs: { level: 2, text: { spans: [{ text: "Hello" }] } } },
})
