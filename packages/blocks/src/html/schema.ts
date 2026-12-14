import { z } from "zod"
import { defineBlock } from "../define.ts"

/** Stored as written; the renderer sanitises it (`sanitizeHtml`). */
export default defineBlock({
  name: "core/html",
  title: "Custom HTML",
  description: "Add custom HTML code and preview it as you edit.",
  category: "widgets",
  icon: "code-xml",
  keywords: ["html", "embed"],
  version: 1,
  attrs: z.object({ content: z.string().max(500_000) }),
  supports: { className: false },
  example: { attrs: { content: "<p>Custom <strong>HTML</strong></p>" } },
})
