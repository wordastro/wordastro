import { z } from "zod"
import { defineBlock } from "../define.ts"

export default defineBlock({
  name: "core/group",
  title: "Group",
  description: "Gather blocks in a layout container.",
  category: "design",
  icon: "group",
  keywords: ["container", "section", "row", "stack", "grid"],
  version: 1,
  attrs: z.object({
    tagName: z
      .enum(["div", "section", "main", "article", "aside", "header", "footer"])
      .default("div"),
    layout: z
      .object({
        type: z.enum(["constrained", "flow", "flex", "grid"]),
        orientation: z.enum(["horizontal", "vertical"]).optional(),
        columns: z.number().int().min(1).max(12).optional(),
      })
      .optional(),
  }),
  supports: {
    color: true,
    typography: true,
    spacing: true,
    dimensions: true,
    border: true,
    shadow: true,
    layout: true,
    align: ["wide", "full"],
    anchor: true,
    className: true,
  },
  allowedBlocks: "all",
  example: { attrs: { tagName: "section" } },
})
