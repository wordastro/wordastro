// Template resolver for definition steps: replaces `{{path}}` and exact `$.` paths without eval.
import { resolvePath } from "../providers/flow-definition.ts"

/** Replaces `{{path}}` templates and exact `$.` paths without evaluating code. */
export function resolveTemplate(value: unknown, data: Record<string, unknown>): unknown {
  return resolveTemplateValue(value, data)
}

function resolveTemplateValue(value: unknown, data: Record<string, unknown>): unknown {
  if (typeof value === "string") {
    if (value.startsWith("$.")) return resolvePath(value.slice(2), data)
    if (!value.includes("{{")) return value
    return value.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_match, rawPath: string) => {
      const path = rawPath.startsWith("$.") ? rawPath.slice(2) : rawPath
      const resolved = resolvePath(path, data)
      if (resolved === undefined || resolved === null) return ""
      return typeof resolved === "string" ? resolved : JSON.stringify(resolved)
    })
  }
  if (Array.isArray(value)) return value.map((item) => resolveTemplateValue(item, data))
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        resolveTemplateValue(item, data),
      ]),
    )
  }
  return value
}
