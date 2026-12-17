// Style candidates per entry and the site-wide class registry (docs/08 §2.3 steps 1-2).
import {
  type BlockNode,
  type BlockRegistry,
  createCoreRegistry,
  fromMarkdown,
  registerComponentBlocks,
} from "@wa/blocks"
import { styleRegistry } from "@wa/db"
import type { WaDatabaseClient } from "@wa/platform"
import { collectCandidates, type StyledNode } from "@wa/style"
import { loadClassValidator } from "@wa/style/delta"
import { and, type SQL, sql } from "drizzle-orm"
import { loadActiveComponents } from "./components.ts"

const sortedUnique = (values: Iterable<string>) => [...new Set(values)].sort()

async function markdownRegistry(db?: WaDatabaseClient): Promise<BlockRegistry> {
  const registry = createCoreRegistry()
  if (!db) return registry
  const components = await loadActiveComponents(db).catch(() => [])
  registerComponentBlocks(
    registry,
    components.map((component) => ({
      name: component.name,
      title: component.label,
      description: component.description ?? undefined,
      fields: component.document.props.map((prop) => ({
        name: prop.name,
        type: prop.type,
        ...(prop.options ? { options: prop.options } : {}),
      })),
    })),
  )
  return registry
}

/**
 * Classes an entry's content renders with: blocks go through `collectCandidates`; Markdown
 * reads its `:::wa` payloads through the same parser as the render path (`apps/web/lib/style.ts`).
 */
export async function candidatesFor(
  content: unknown,
  contentFormat = "blocks",
  db?: WaDatabaseClient,
): Promise<string[]> {
  if (contentFormat === "blocks") {
    return Array.isArray(content)
      ? sortedUnique(collectCandidates(content as readonly StyledNode[]))
      : []
  }
  if (contentFormat !== "markdown" && contentFormat !== "mdx") return []
  if (typeof content !== "string" || content === "") return []
  try {
    const isValidClass = await loadClassValidator()
    const blocks = fromMarkdown(content, await markdownRegistry(db), { isValidClass })
    return sortedUnique(collectCandidates(blocks as readonly BlockNode[]))
  } catch (error) {
    console.error("Markdown style blocks failed to convert", error)
    return []
  }
}

/**
 * Registry statements for a before/after candidate change, to batch with the content write:
 * new candidates are upserted with `ref_count + 1`; removed ones decrement (never below 0).
 * Rows at 0 stay for the later GC job.
 */
export function syncStyleRegistry(
  db: WaDatabaseClient,
  before: readonly string[],
  after: readonly string[],
  guard?: SQL,
): unknown[] {
  const prev = new Set(before)
  const next = new Set(after)
  const added = sortedUnique([...next].filter((candidate) => !prev.has(candidate)))
  const removed = sortedUnique([...prev].filter((candidate) => !next.has(candidate)))
  const statements: unknown[] = []
  if (added.length > 0) {
    const firstSeen = Date.now()
    statements.push(
      db
        .insert(styleRegistry)
        .select(
          sql`select value, ${firstSeen}, 1 from json_each(${JSON.stringify(added)}) where ${guard ?? sql`1`}`,
        )
        .onConflictDoUpdate({
          target: styleRegistry.candidate,
          set: { refCount: sql`ref_count + 1` },
        }),
    )
  }
  if (removed.length > 0) {
    statements.push(
      db
        .update(styleRegistry)
        .set({
          refCount: sql`case when ref_count > 0 then ref_count - 1 else 0 end`,
        })
        .where(
          and(
            sql`${styleRegistry.candidate} in (select value from json_each(${JSON.stringify(removed)}))`,
            guard,
          ),
        ),
    )
  }
  return statements
}
