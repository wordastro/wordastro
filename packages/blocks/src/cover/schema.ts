import { z } from "zod"
import { defineBlock } from "../define.ts"
import { safeHref } from "../rich-text.ts"

const imageUrl = safeHref().refine((url) => !/^\s*(mailto|tel):/i.test(url), {
  message: "Image URLs must be http(s) or relative",
})

/** Image with a tinted overlay and blocks on top (docs/07 §5 `core/cover`). */
export default defineBlock({
  name: "core/cover",
  title: "Cover",
  description: "Add an image with a text overlay.",
  category: "media",
  icon: "cover",
  keywords: ["hero", "banner", "background"],
  version: 1,
  attrs: z.object({
    mediaId: z.string().max(64).optional(),
    url: imageUrl.optional(),
    alt: z.string().max(1000).default(""),
    /** Overlay colour: a hex value or a theme colour token. */
    overlayColor: z
      .string()
      .regex(/^(#[0-9a-fA-F]{3,8}|[a-z][a-z0-9-]{0,40})$/)
      .default("#000000"),
    dimRatio: z.number().int().min(0).max(100).default(50),
    tagName: z.enum(["div", "section", "header"]).default("div"),
  }),
  supports: {
    spacing: true,
    dimensions: true,
    align: ["wide", "full"],
    anchor: true,
    className: true,
  },
  allowedBlocks: "all",
  example: { attrs: { url: "/wa-media/example.jpg", dimRatio: 40 } },
})
