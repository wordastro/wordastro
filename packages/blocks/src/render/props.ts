import type { BlockNode } from "../document.ts"

/** Props every block renderer takes; `class` is the validated style + className classes. */
export interface RenderProps {
  block: BlockNode
  class?: string | undefined
  /** Current page path for forms that return to their page after submitting. */
  returnPath?: string | undefined
}
