import { z } from "zod"
import { defineBlock } from "../define.ts"
import { richText, safeHref } from "../rich-text.ts"

const imageUrl = safeHref().refine((url) => !/^\s*(mailto|tel):/i.test(url), {
  message: "Image URLs must be http(s) or relative",
})

export default defineBlock({
  name: "core/image",
  title: "Image",
  description: "Insert an image to make a visual statement.",
  category: "media",
  icon: "image",
  keywords: ["photo", "picture"],
  version: 1,
  attrs: z
    .object({
      mediaId: z.string().max(64).optional(),
      url: imageUrl.optional(),
      alt: z.string().max(1000).default(""),
      caption: richText().optional(),
      title: z.string().max(500).optional(),
      width: z.number().int().min(1).max(20_000).optional(),
      height: z.number().int().min(1).max(20_000).optional(),
      aspectRatio: z
        .string()
        .regex(/^\d+(\.\d+)?\/\d+(\.\d+)?$/)
        .optional(),
      scale: z.enum(["cover", "contain"]).optional(),
      sizeSlug: z
        .string()
        .regex(/^[a-z0-9-]+$/)
        .max(40)
        .optional(),
      href: safeHref().optional(),
      linkDestination: z.enum(["none", "media", "attachment", "custom"]).optional(),
      linkTarget: z.literal("_blank").optional(),
      rel: z
        .string()
        .regex(/^[a-z]+( [a-z]+)*$/)
        .max(100)
        .optional(),
      lightbox: z.boolean().optional(),
    })
    .refine((attrs) => attrs.mediaId || attrs.url, { message: "An image needs mediaId or url" }),
  supports: {
    border: true,
    shadow: true,
    dimensions: true,
    align: true,
    anchor: true,
    className: true,
  },
  example: { attrs: { url: "/wa-media/example.jpg", alt: "Example" } },
})
