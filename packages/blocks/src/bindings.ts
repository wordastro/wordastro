// Field bindings (docs/21 §9.2): a block prop can bind to entry/site/term/user data; at render
// time the bound value replaces the prop while the stored tree keeps the binding declaration.
import type { BlockNode } from "./document.ts"

export type BindingSource = "entry" | "site" | "term" | "user"
export interface FieldBinding {
  source: BindingSource
  field: string
}
export type BindingValues = Partial<Record<BindingSource, Record<string, unknown>>>

function apply(node: BlockNode, values: BindingValues): BlockNode {
  const raw = node.attrs.bindings
  let attrs = node.attrs
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [prop, binding] of Object.entries(raw as Record<string, unknown>)) {
      if (!binding || typeof binding !== "object") continue
      const { source, field } = binding as Partial<FieldBinding>
      if (typeof source !== "string" || typeof field !== "string") continue
      const bag = values[source as BindingSource]
      if (!bag || !Object.hasOwn(bag, field) || bag[field] === undefined) continue
      if (attrs === node.attrs) attrs = { ...node.attrs }
      attrs[prop] = bag[field]
    }
  }
  let children = node.children
  if (node.children?.length) {
    const resolved = node.children.map((child) => apply(child, values))
    if (resolved.some((child, index) => child !== node.children?.[index])) children = resolved
  }
  let slots = node.slots
  if (node.slots) {
    const entries = Object.entries(node.slots)
    const resolved = entries.map(
      ([name, list]) => [name, list.map((child) => apply(child, values))] as const,
    )
    if (
      resolved.some(([, list], index) =>
        list.some((child, at) => child !== entries[index]?.[1][at]),
      )
    ) {
      slots = Object.fromEntries(resolved)
    }
  }
  if (attrs === node.attrs && children === node.children && slots === node.slots) return node
  return { ...node, attrs, ...(children ? { children } : {}), ...(slots ? { slots } : {}) }
}

/** Returns a resolved copy of the tree; unknown sources/fields keep the stored prop value. */
export function resolveBindings(blocks: readonly BlockNode[], values: BindingValues): BlockNode[] {
  return blocks.map((block) => apply(block, values))
}
