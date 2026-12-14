import { z } from "zod"
import { defineBlock } from "../define.ts"

/** Holds a block whose type is not registered (disabled plugin), so its content is never lost. */
export default defineBlock({
  name: "core/missing",
  title: "Missing block",
  category: "text",
  icon: "circle-help",
  version: 1,
  attrs: z.object({
    originalType: z.string().max(100),
    original: z.record(z.string(), z.unknown()),
  }),
  supports: { inserter: false, className: false },
})
