// Flow definition schema and safe `$.` data resolver (docs/10 provider.md §10).
import { z } from "zod"

const CALL_PATTERN = /^([a-z][a-z0-9_-]*)(?:@(\d+))?\.([a-zA-Z][a-zA-Z0-9_-]*)$/
const FLOW_PATTERN = /^[a-z][a-z0-9._-]*@\d+$/

export interface FlowCall {
  ref: string
  op: string
}

/** Parses `contract.op` or `contract@N.op`; the version defaults to 1. */
export function parseFlowCall(value: string): FlowCall | null {
  const match = CALL_PATTERN.exec(value)
  if (!match) return null
  const id = match[1] ?? ""
  const version = match[2] ?? "1"
  return { ref: `${id}@${version}`, op: match[3] ?? "" }
}

function callSchema() {
  return z.string().refine((value) => parseFlowCall(value) !== null, {
    message: "Invalid provider call reference",
  })
}

export const flowDefinitionSchema = z.object({
  flow: z.string().regex(FLOW_PATTERN, "Invalid flow name"),
  on: z.string().min(1),
  steps: z
    .array(
      z.object({
        call: callSchema(),
        input: z.record(z.string(), z.unknown()),
        compensate: callSchema().optional(),
      }),
    )
    .min(1)
    .max(10),
})

export type FlowDefinition = z.infer<typeof flowDefinitionSchema>

const BLOCKED_SEGMENTS = new Set(["__proto__", "prototype", "constructor"])

/** Resolves a dot path (without the leading `$.`) against flow data; never evaluates code. */
export function resolvePath(path: string, data: Record<string, unknown>): unknown {
  let current: unknown = data
  for (const segment of path.split(".")) {
    if (!segment || BLOCKED_SEGMENTS.has(segment)) return undefined
    if (current === null || typeof current !== "object") return undefined
    current = (current as Record<string, unknown>)[segment]
  }
  return current
}

function resolveValue(value: unknown, data: Record<string, unknown>): unknown {
  if (typeof value === "string" && value.startsWith("$.")) {
    return resolvePath(value.slice(2), data)
  }
  if (Array.isArray(value)) return value.map((item) => resolveValue(item, data))
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        resolveValue(item, data),
      ]),
    )
  }
  return value
}

/** Resolves every `$.` value inside a step input against flow data. */
export function resolveFlowInput(
  input: Record<string, unknown>,
  data: Record<string, unknown>,
): Record<string, unknown> {
  return resolveValue(input, data) as Record<string, unknown>
}
