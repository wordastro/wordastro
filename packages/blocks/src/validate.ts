// validateDocument: checks and normalises a block tree before it is stored (docs/07 §5.8).
import type { z } from "zod"
import type { BlockDefinition, BlockRegistry } from "./define.ts"
import {
  type BlockNode,
  blockEnvelopeSchema,
  documentBytes,
  MAX_DEPTH,
  MAX_DOCUMENT_BYTES,
} from "./document.ts"
import { KEY_PATTERN, newKey } from "./key.ts"

export const MISSING_BLOCK = "core/missing"

export interface DocumentIssue {
  /** Dotted path from the document root, e.g. `0.children.1.attrs.level`. */
  path: string
  message: string
}

export interface ValidateOptions {
  /**
   * Decides whether one "Additional CSS class" candidate is allowed (docs/08 §4). Invalid ones are
   * dropped with a warning. Defaults to `isPlainClass`; `@wa/style` plugs in its validator here.
   */
  isValidClass?: (candidate: string) => boolean
}

export type ValidateResult =
  | { ok: true; blocks: BlockNode[]; warnings: DocumentIssue[] }
  | { ok: false; issues: DocumentIssue[] }

/**
 * shortcut: plain utility classes only (no arbitrary `[...]` values or `!`), until `@wa/style`
 * exposes its class validator; then pass it as `isValidClass`.
 */
export const isPlainClass = (candidate: string) =>
  candidate.length <= 100 && /^-?[a-z0-9][a-z0-9:/._-]*$/.test(candidate)

/**
 * Validates every block against its definition and returns the normalised tree.
 * - Unknown (or newer than supported) `_type` becomes `core/missing` holding the original block,
 *   so content survives a disabled plugin.
 * - Missing, malformed or duplicate `_key`s are replaced with fresh keys (the first occurrence
 *   keeps its key). Rejecting would fail whole saves over a bookkeeping detail that the server
 *   can fix safely; references (comment anchors) point at the surviving first key.
 */
export function validateDocument(
  input: unknown,
  registry: BlockRegistry,
  options: ValidateOptions = {},
): ValidateResult {
  const issues: DocumentIssue[] = []
  const warnings: DocumentIssue[] = []
  if (documentBytes(input) > MAX_DOCUMENT_BYTES) {
    return {
      ok: false,
      issues: [{ path: "", message: "The document is larger than 2 MB; split it into pages" }],
    }
  }
  if (!Array.isArray(input)) {
    return { ok: false, issues: [{ path: "", message: "Block content must be an array" }] }
  }
  const isValidClass = options.isValidClass ?? isPlainClass
  const keys = new Set<string>()

  const walk = (list: unknown[], parent: BlockDefinition | null, base: string[]): BlockNode[] =>
    list.flatMap((raw, index) => {
      const at = [...base, String(index)]
      const node = block(raw, parent, at)
      return node ? [node] : []
    })

  function block(raw: unknown, parent: BlockDefinition | null, at: string[]): BlockNode | null {
    const fail = (message: string, path: (string | number | symbol)[] = []) => {
      issues.push({ path: [...at, ...path.map(String)].join("."), message })
      return null
    }
    if (at.length / 2 > MAX_DEPTH) return fail(`Blocks nest deeper than ${MAX_DEPTH} levels`)
    const type = (raw as { _type?: unknown } | null)?._type
    if (typeof raw !== "object" || raw === null || typeof type !== "string") {
      return fail("A block needs a _type")
    }
    let definition = registry.get(type)
    const version = (raw as { _version?: unknown })._version
    if (!definition || (typeof version === "number" && version > definition.version)) {
      definition = registry.get(MISSING_BLOCK)
      if (!definition) return fail(`Unknown block type "${type}"`)
      raw = {
        _type: MISSING_BLOCK,
        _key: (raw as { _key?: unknown })._key,
        attrs: { originalType: type, original: raw },
      }
    }
    const envelope = blockEnvelopeSchema.safeParse(raw)
    if (!envelope.success) return fail(firstIssue(envelope.error), envelope.error.issues[0]?.path)
    const node = envelope.data

    let attrs = node.attrs
    if (node._version < definition.version) {
      try {
        attrs = definition.migrate?.(node._version, attrs) ?? attrs
      } catch (error) {
        return fail(`Migration from version ${node._version} failed: ${String(error)}`)
      }
    }
    const parsed = definition.attrs.safeParse(attrs)
    if (!parsed.success) {
      for (const issue of parsed.error.issues) fail(issue.message, ["attrs", ...issue.path])
      return null
    }

    if (definition.name !== MISSING_BLOCK) {
      if (definition.parent && !definition.parent.includes(parent?.name ?? "")) {
        return fail(`${definition.name} must be inside ${definition.parent.join(" or ")}`)
      }
      const allowed = parent?.allowedBlocks
      if (parent && allowed !== "all" && !allowed?.includes(definition.name)) {
        return fail(`${definition.name} is not allowed inside ${parent.name}`)
      }
    }
    if (node.children?.length && !definition.allowedBlocks) {
      return fail(`${definition.name} cannot contain blocks`, ["children"])
    }
    const rawSlots = (raw as { slots?: unknown }).slots
    if (rawSlots !== undefined) {
      if (!definition.allowedBlocks) return fail(`${definition.name} cannot have slots`, ["slots"])
      if (typeof rawSlots !== "object" || rawSlots === null || Array.isArray(rawSlots)) {
        return fail("Slots must be an object", ["slots"])
      }
      for (const [name, list] of Object.entries(rawSlots)) {
        if (!/^[A-Za-z_$][\w$]*$/.test(name)) {
          return fail(`Invalid slot name "${name}"`, ["slots"])
        }
        if (!Array.isArray(list)) return fail("A slot must be an array of blocks", ["slots", name])
      }
    }

    let key = typeof node._key === "string" ? node._key : ""
    if (!KEY_PATTERN.test(key) || keys.has(key)) {
      do key = newKey()
      while (keys.has(key))
    }
    keys.add(key)

    const out: BlockNode = {
      _type: definition.name,
      _key: key,
      _version: definition.version,
      attrs: parsed.data,
    }
    if (node.style && Object.keys(node.style).length > 0) out.style = node.style
    if (node.name !== undefined) out.name = node.name
    if (node.locked) out.locked = true
    if (node.hidden) out.hidden = true
    if (node.note !== undefined) out.note = node.note
    if (node.className !== undefined) {
      const classes = node.className.split(/\s+/).filter(Boolean)
      const kept = classes.filter((candidate) => isValidClass(candidate))
      for (const dropped of classes.filter((candidate) => !kept.includes(candidate))) {
        warnings.push({
          path: [...at, "className"].join("."),
          message: `Dropped class "${dropped}"`,
        })
      }
      if (kept.length > 0) out.className = kept.join(" ")
    }
    if (definition.allowedBlocks)
      out.children = walk(node.children ?? [], definition, [...at, "children"])
    if (definition.allowedBlocks && rawSlots && typeof rawSlots === "object") {
      const slots: Record<string, BlockNode[]> = {}
      for (const [name, list] of Object.entries(rawSlots as Record<string, unknown[]>)) {
        slots[name] = walk(list, definition, [...at, "slots", name])
      }
      if (Object.keys(slots).length > 0) out.slots = slots
    }
    return out
  }

  const blocks = walk(input, null, [])
  return issues.length > 0 ? { ok: false, issues } : { ok: true, blocks, warnings }
}

const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Invalid block"
