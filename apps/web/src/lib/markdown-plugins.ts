// Markdown directives for DB entries (docs/21 §9): `:::wa{type}` renders a block payload and
// `:field{name}` renders an escaped value from `entry.data`. Raw HTML is disabled (docs/05 §6).
import type { BlockNode } from "@wa/blocks"
import { markdownRegistry } from "./markdown-registry"

interface Node {
  type: string
  name?: string | null
  value?: unknown
  attributes?: Record<string, string | null | undefined> | null
  children?: Node[]
  position?: { start?: { offset?: number | null }; end?: { offset?: number | null } }
}
interface File {
  value?: unknown
  data?: { astro?: { frontmatter?: Record<string, unknown> } }
}
export interface WaDirectiveOptions {
  /** Test/editor seam; production lazily imports the Astro container renderer. */
  renderBlocks?: (blocks: readonly BlockNode[], data?: Record<string, unknown>) => Promise<string>
}

type Validation = {
  fromMarkdown: (
    md: string,
    registry: Awaited<ReturnType<typeof markdownRegistry>>,
    options: { isValidClass: (name: string) => boolean },
  ) => BlockNode[]
  isValidClass: (name: string) => boolean
}

let validation: Promise<Validation> | undefined
function loadValidation(): Promise<Validation> {
  if (validation) return validation
  validation = Promise.all([import("@wa/blocks"), import("@wa/style/delta")]).then(
    async ([blocks, delta]) => ({
      fromMarkdown: blocks.fromMarkdown,
      isValidClass: await delta.loadClassValidator(),
    }),
  )
  return validation
}

const defaultRender = async (blocks: readonly BlockNode[], data?: Record<string, unknown>) =>
  (await import("./markdown-blocks")).renderBlocks(blocks, data)

/**
 * Drops raw HTML nodes from the Markdown AST. DB authors are lower-trust than repository
 * Markdown; disabling raw HTML means `<script>` and friends never reach the page. `:::wa`
 * output is generated after this pass from validated blocks and sanitised by `Blocks.astro`.
 */
export function stripRawHtml() {
  const remove = (parent: Node): void => {
    const children = parent.children
    if (!children) return
    for (let index = children.length - 1; index >= 0; index -= 1) {
      const child = children[index]
      if (!child) continue
      if (child.type === "html") {
        children.splice(index, 1)
        continue
      }
      remove(child)
    }
  }
  return (tree: Node): void => remove(tree)
}

const off = (value: unknown) => (typeof value === "number" ? value : undefined)
const asText = (value: unknown): string => {
  if (value == null) return ""
  if (value instanceof Date) return value.toISOString()
  if (typeof value === "object") return JSON.stringify(value)
  return String(value)
}

/** Renders `:::wa` blocks and inline `:field{}` values; invalid payloads are logged and skipped. */
export function waDirectives(options: WaDirectiveOptions = {}) {
  const render = options.renderBlocks ?? defaultRender
  const transform = async (parent: Node, source: string, data: Record<string, unknown>) => {
    const children = parent.children
    if (!children) return
    for (let index = 0; index < children.length; index += 1) {
      const node = children[index]
      if (!node) continue
      if (node.type === "textDirective" && node.name === "field") {
        const name = node.attributes?.name
        const value = name && Object.hasOwn(data, name) ? asText(data[name]) : ""
        children[index] = { type: "text", value }
        continue
      }
      if (node.type === "containerDirective" && node.name === "wa") {
        const start = off(node.position?.start?.offset)
        const end = off(node.position?.end?.offset)
        try {
          if (start === undefined || end === undefined) throw new Error("Missing source range")
          const { fromMarkdown, isValidClass } = await loadValidation()
          const blocks = fromMarkdown(source.slice(start, end), await markdownRegistry(), {
            isValidClass,
          })
          const html = await render(blocks, data)
          if (html) children[index] = { type: "html", value: html }
          else children.splice(index--, 1)
        } catch (error) {
          // An invalid payload must not break the page: log it and drop the directive.
          console.error("Skipping invalid :::wa block", error)
          children.splice(index--, 1)
        }
        continue
      }
      if (node.children) await transform(node, source, data)
    }
  }
  return async (tree: Node, file: File): Promise<void> => {
    const source = typeof file.value === "string" ? file.value : ""
    await transform(tree, source, file.data?.astro?.frontmatter ?? {})
  }
}
