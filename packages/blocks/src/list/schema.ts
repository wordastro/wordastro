import { z } from "zod"
import { defineBlock } from "../define.ts"

export default defineBlock({
  name: "core/list",
  title: "List",
  description: "An organized collection of items displayed in a specific order.",
  category: "text",
  icon: "list",
  keywords: ["bullet", "ordered"],
  version: 1,
  attrs: z.object({
    ordered: z.boolean().default(false),
    start: z.number().int().optional(),
    reversed: z.boolean().optional(),
    type: z.enum(["1", "a", "A", "i", "I", "disc", "circle", "square"]).optional(),
  }),
  supports: { color: true, typography: true, dimensions: true, anchor: true, className: true },
  allowedBlocks: ["core/list-item"],
  transforms: { to: ["core/paragraph", "core/heading", "core/quote"], from: ["core/paragraph"] },
  example: {
    attrs: { ordered: false },
    children: [
      {
        _type: "core/list-item",
        _key: "item1",
        _version: 1,
        attrs: { text: { spans: [{ text: "One", marks: [] }], markDefs: [] } },
      },
    ],
  },
})
