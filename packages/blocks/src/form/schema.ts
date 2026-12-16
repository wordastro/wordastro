import { z } from "zod"
import { defineBlock } from "../define.ts"

/** A form for a public action of an approved definition (docs/10 provider.md §3.1). */
export default defineBlock({
  name: "core/form",
  title: "Form",
  description: "A form that submits to a public action of an approved definition.",
  category: "widgets",
  icon: "form-input",
  keywords: ["form", "definition", "submit"],
  version: 1,
  attrs: z.object({
    definition: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[a-z][a-z0-9-]*$/, "Use a lowercase slug"),
    action: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[a-z][a-z0-9_-]*$/, "Invalid action name")
      .default("submit"),
    submitLabel: z.string().trim().min(1).max(100).optional(),
    successMessage: z.string().trim().min(1).max(500).optional(),
  }),
  supports: { spacing: true, anchor: true, className: true },
  example: { attrs: { definition: "contact-form", action: "submit" } },
})
