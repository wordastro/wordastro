// Small builders for built-in theme pattern block trees.
import type { BlockNode } from "@wa/blocks"

export const richText = (value: string) => ({ spans: [{ text: value, marks: [] }], markDefs: [] })
export const themeNode = (
  type: string,
  key: string,
  attrs: Record<string, unknown>,
  className?: string,
  children?: BlockNode[],
): BlockNode => ({
  _type: type,
  _key: key,
  _version: 1,
  attrs,
  ...(className ? { className } : {}),
  ...(children ? { children } : {}),
})
