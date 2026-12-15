// Site editor autosave draft (docs/20): keeps the editor's unsaved tree in `options` so a reload
// can offer restoring it; saving/publishing clears the draft and revisions stay unchanged.
import type { BlockNode } from "@wa/blocks"
import { nowIso, options } from "@wa/db"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { parseInput, requireCan, type ServiceContext } from "./context.ts"
import { checkDesign, DESIGN_AUTOSAVE_KEY, DESIGN_CAPABILITY } from "./site-design.ts"

export const designAutosaveInput = z.object({ content: z.unknown() })

export interface DesignAutosave {
  content: BlockNode[]
  savedAt: string
}

/** Current autosave draft, or null when absent/invalid. */
export async function getDesignAutosave(ctx: ServiceContext): Promise<DesignAutosave | null> {
  requireCan(ctx, DESIGN_CAPABILITY)
  const [row] = await ctx.platform.db.client
    .select()
    .from(options)
    .where(eq(options.key, DESIGN_AUTOSAVE_KEY))
  const value = row?.value as { content?: unknown; savedAt?: unknown } | null | undefined
  if (!value || !Array.isArray(value.content) || typeof value.savedAt !== "string") return null
  try {
    const content = await checkDesign(value.content, ctx.platform.db)
    return { content, savedAt: value.savedAt }
  } catch {
    return null
  }
}

/** Validates and stores a draft; the live design and its revisions are untouched. */
export async function saveDesignAutosave(
  ctx: ServiceContext,
  input: z.input<typeof designAutosaveInput>,
): Promise<DesignAutosave> {
  requireCan(ctx, DESIGN_CAPABILITY)
  const data = parseInput(designAutosaveInput, input)
  const content = await checkDesign(data.content, ctx.platform.db)
  const savedAt = nowIso()
  await ctx.platform.db.client
    .insert(options)
    .values({
      key: DESIGN_AUTOSAVE_KEY,
      value: { content, savedAt, authorId: ctx.user?.id ?? null },
      autoload: false,
    })
    .onConflictDoUpdate({
      target: options.key,
      set: { value: { content, savedAt, authorId: ctx.user?.id ?? null } },
    })
  return { content, savedAt }
}

export async function clearDesignAutosave(ctx: ServiceContext): Promise<{ cleared: boolean }> {
  requireCan(ctx, DESIGN_CAPABILITY)
  await ctx.platform.db.client.delete(options).where(eq(options.key, DESIGN_AUTOSAVE_KEY))
  return { cleared: true }
}
