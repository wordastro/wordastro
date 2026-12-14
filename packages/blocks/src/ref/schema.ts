import { z } from "zod"
import { defineBlock } from "../define.ts"

export default defineBlock({
  name: "core/ref",
  title: "Synced section",
  description: "A section stored as a synced pattern; editing its source updates every page.",
  category: "design",
  icon: "component",
  version: 1,
  attrs: z.object({
    ref: z.string().min(1).max(64),
    overrides: z.record(z.string().max(64), z.record(z.string().max(64), z.unknown())).optional(),
  }),
  supports: { spacing: true, anchor: true, className: true },
})
