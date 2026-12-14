// Trust-boundary check for template documents that cross the network (docs/21 §10.2 step 3).
import {
  MAX_TEMPLATE_BYTES,
  MAX_TEMPLATE_DEPTH,
  type TemplateDocument,
  templateDocumentSchema,
} from "./schema.ts"

/** Nesting depth of any JSON value; the limit is checked before Zod recurses into it. */
function depthOf(value: unknown, limit: number, depth = 0): number {
  if (depth > limit || value === null || typeof value !== "object") return depth
  let max = depth
  for (const child of Object.values(value)) {
    max = Math.max(max, depthOf(child, limit, depth + 1))
    if (max > limit) break
  }
  return max
}

export type ParseTemplateResult =
  | { ok: true; doc: TemplateDocument }
  | { ok: false; issues: { path: string; message: string }[] }

/** Size, depth, then shape. Use this for every document that crosses the network. */
export function parseTemplateDocument(input: unknown): ParseTemplateResult {
  let bytes: number
  try {
    bytes = new TextEncoder().encode(JSON.stringify(input) ?? "").length
  } catch {
    return { ok: false, issues: [{ path: "", message: "The document is not JSON" }] }
  }
  if (bytes > MAX_TEMPLATE_BYTES) {
    return { ok: false, issues: [{ path: "", message: "The template is larger than 256 kB" }] }
  }
  // Each template level adds a few JSON levels (node, children array, expression).
  if (depthOf(input, MAX_TEMPLATE_DEPTH * 4) > MAX_TEMPLATE_DEPTH * 4) {
    return { ok: false, issues: [{ path: "", message: "The template is nested too deeply" }] }
  }
  const result = templateDocumentSchema.safeParse(input)
  if (result.success) return { ok: true, doc: result.data }
  return {
    ok: false,
    issues: result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
  }
}
