// Shared AI/MCP tool registry (docs/09 §5): every tool has a Zod input schema, a capability check
// and a service-level handler, so the builder, MCP server and future assistant use the same set.
import type { BlockNode } from "@wa/blocks"
import { z } from "zod"
import { can } from "../auth/capabilities.ts"
import { listChangesets, proposeChangeset } from "../changesets/service.ts"
import { msg } from "../msg.ts"
import { builderBriefSchema, builderBuildSchema, buildSite, planSite } from "./ai-builder.ts"
import { editImage, generateImage, imageEditSchema, imageGenerateSchema } from "./ai-image.ts"
import { insertBlock, moveBlock, removeBlock, updateBlock } from "./block-edit.ts"
import { getCollection, listCollections } from "./collections.ts"
import { parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { createEntry, getEntry, listEntries, updateEntry } from "./entries.ts"
import { entryCreateSchema, entryListSchema, entryUpdateSchema } from "./entry-input.ts"
import { publishEntry, unpublishEntry } from "./entry-status.ts"
import { setEntryTerms } from "./entry-terms.ts"
import {
  createFieldGroup,
  fieldGroupCreateSchema,
  getFieldGroup,
  listFieldGroups,
  updateFieldGroup,
} from "./field-groups.ts"
import { getMedia, listMedia, mediaListSchema, mediaUpdateSchema, updateMedia } from "./media.ts"
import { mediaFromUrlSchema, uploadMediaFromUrl } from "./media-url.ts"
import { addMenuItem, deleteMenuItem } from "./menu-items.ts"
import { getMenuLocations, setMenuLocations } from "./menu-locations.ts"
import { createMenu, getMenu, listMenus, MENU_CAPABILITY, updateMenu } from "./menus.ts"
import { getOptions, setOptions } from "./options.ts"
import { createPattern, duplicatePattern, listPatterns, patternCreateSchema } from "./patterns.ts"
import { describeProvider, listProviders } from "./providers.ts"
import { createRedirect, listNotFound, listRedirects, redirectInputSchema } from "./redirects.ts"
import { searchEntries, searchInputSchema } from "./search.ts"
import { entrySeoSchema, seoOf } from "./seo.ts"
import { analyzeSeo } from "./seo-analysis.ts"
import { createTerm, listTaxonomies, listTerms, termCreateSchema } from "./taxonomies.ts"
import { listWidgetAreas, replaceWidgetArea, WIDGET_CAPABILITY } from "./widgets.ts"

export interface AiTool {
  name: string
  description: string
  capability: string
  input: z.ZodType
  run: (ctx: ServiceContext, input: never) => Promise<unknown>
}

const idInput = z.object({ id: z.string().min(1).max(64) })

const settingsInput = z.object({
  blogname: z.string().max(200).optional(),
  blogdescription: z.string().max(500).optional(),
  locale: z.string().max(35).optional(),
  timezone: z.string().max(100).optional(),
  show_on_front: z.enum(["posts", "page"]).optional(),
  posts_per_page: z.number().int().min(1).max(100).optional(),
  blog_public: z.boolean().optional(),
})

const blockKeyInput = z.object({
  id: z.string().min(1).max(64),
  key: z.string().min(1).max(64),
})
const blockPosition = z.enum(["before", "after", "inside-start", "inside-end"])
const blockNode = z.record(z.string(), z.unknown())

async function editBlocks(
  ctx: ServiceContext,
  id: string,
  edit: (blocks: BlockNode[]) => BlockNode[],
): Promise<unknown> {
  const entry = await getEntry(ctx, id)
  if (entry.contentFormat !== "blocks" || !Array.isArray(entry.content)) {
    throw new ServiceError(
      422,
      "VALIDATION_ERROR",
      msg("Block tools require a blocks-format entry."),
    )
  }
  return updateEntry(ctx, id, { content: edit(entry.content as BlockNode[]) })
}

const fieldGroupSaveSchema = z.object({
  key: z.string().min(1).max(64).optional(),
  title: fieldGroupCreateSchema.shape.title,
  active: z.boolean().optional(),
  location: fieldGroupCreateSchema.shape.location,
  fields: fieldGroupCreateSchema.shape.fields,
  settings: z.record(z.string(), z.unknown()).optional(),
  menuOrder: z.number().int().min(0).max(100_000).optional(),
})

const menuQueryInput = z
  .object({
    menuId: z.string().min(1).max(64).optional(),
    location: z.string().min(1).max(40).optional(),
    locale: z.string().min(2).max(35).optional(),
  })
  .optional()

const menuSetInput = z.object({
  location: z.enum(["primary", "footer"]).default("primary"),
  locale: z.string().min(2).max(35).default("en"),
  label: z.string().min(1).max(200).optional(),
  replace: z.boolean().default(false),
  items: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(200),
        url: z.string().trim().min(1).max(2000),
      }),
    )
    .max(50),
})

export const AI_TOOLS: AiTool[] = [
  {
    name: "site.getInfo",
    description: "Read the public site title, description, locale and front page settings.",
    capability: "settings:manage",
    input: z.object({}),
    run: async (ctx) =>
      getOptions(ctx, [
        "site:blogname",
        "site:blogdescription",
        "site:locale",
        "site:show_on_front",
        "site:posts_per_page",
      ]),
  },
  {
    name: "site.plan",
    description: "Plan a new website from a brief (title, tagline, palette, sections, pages).",
    capability: "ai:build",
    input: builderBriefSchema,
    run: async (ctx, input) => planSite(ctx, input as z.input<typeof builderBriefSchema>),
  },
  {
    name: "site.build",
    description: "Build and save the home design, settings and draft pages from a brief or plan.",
    capability: "ai:build",
    input: builderBuildSchema,
    run: async (ctx, input) => buildSite(ctx, input as z.input<typeof builderBuildSchema>),
  },
  {
    name: "site.updateSettings",
    description: "Update public site settings such as title, tagline, locale or front page mode.",
    capability: "settings:manage",
    input: settingsInput,
    run: async (ctx, input) => {
      const value = input as z.infer<typeof settingsInput>
      const patch: Record<string, unknown> = {}
      if (value.blogname !== undefined) patch["site:blogname"] = value.blogname
      if (value.blogdescription !== undefined) patch["site:blogdescription"] = value.blogdescription
      if (value.locale !== undefined) patch["site:locale"] = value.locale
      if (value.timezone !== undefined) patch["site:timezone_string"] = value.timezone
      if (value.show_on_front !== undefined) patch["site:show_on_front"] = value.show_on_front
      if (value.posts_per_page !== undefined) patch["site:posts_per_page"] = value.posts_per_page
      if (value.blog_public !== undefined) patch["site:blog_public"] = value.blog_public
      return setOptions(ctx, patch)
    },
  },
  {
    name: "schema.getCollection",
    description: "Get one collection definition including its custom fields.",
    capability: "content:read",
    input: z.object({ slug: z.string().min(1).max(100) }),
    run: async (ctx, input) => getCollection(ctx, (input as { slug: string }).slug),
  },
  {
    name: "schema.listCollections",
    description: "List collections (content types) on the site.",
    capability: "content:read",
    input: z.object({}),
    run: async (ctx) => listCollections(ctx),
  },
  {
    name: "content.list",
    description: "List entries in a collection, optionally filtered by status.",
    capability: "content:read",
    input: entryListSchema,
    run: async (ctx, input) => listEntries(ctx, input as z.input<typeof entryListSchema>),
  },
  {
    name: "content.get",
    description: "Get one entry including its custom field data and body.",
    capability: "content:read",
    input: idInput,
    run: async (ctx, input) => getEntry(ctx, (input as { id: string }).id),
  },
  {
    name: "content.create",
    description: "Create a draft or published entry in a collection.",
    capability: "content:create",
    input: entryCreateSchema,
    run: async (ctx, input) => createEntry(ctx, input as z.input<typeof entryCreateSchema>),
  },
  {
    name: "content.update",
    description: "Update an entry's title, content, status or custom field data.",
    capability: "content:edit_own",
    input: z.object({ id: z.string().min(1).max(64), patch: entryUpdateSchema }),
    run: async (ctx, input) => {
      const value = input as { id: string; patch: z.input<typeof entryUpdateSchema> }
      return updateEntry(ctx, value.id, value.patch)
    },
  },
  {
    name: "content.blocks.insert",
    description:
      "Insert a block into a blocks-format entry at the root or relative to a block key.",
    capability: "content:edit_own",
    input: z.object({
      id: z.string().min(1).max(64),
      block: blockNode,
      targetKey: z.string().min(1).max(64).optional(),
      position: blockPosition.optional(),
    }),
    run: async (ctx, input) => {
      const value = input as {
        id: string
        block: Record<string, unknown>
        targetKey?: string
        position?: "before" | "after" | "inside-start" | "inside-end"
      }
      return editBlocks(ctx, value.id, (blocks) =>
        insertBlock(blocks, {
          block: value.block,
          ...(value.targetKey ? { targetKey: value.targetKey } : {}),
          ...(value.position ? { position: value.position } : {}),
        }),
      )
    },
  },
  {
    name: "content.blocks.update",
    description: "Merge attrs or replace one block (keeping its key) in a blocks-format entry.",
    capability: "content:edit_own",
    input: blockKeyInput.extend({
      attrs: z.record(z.string(), z.unknown()).optional(),
      className: z.string().max(2000).nullable().optional(),
      block: blockNode.optional(),
    }),
    run: async (ctx, input) => {
      const value = input as {
        id: string
        key: string
        attrs?: Record<string, unknown>
        className?: string | null
        block?: Record<string, unknown>
      }
      return editBlocks(ctx, value.id, (blocks) =>
        updateBlock(blocks, {
          key: value.key,
          ...(value.attrs ? { attrs: value.attrs } : {}),
          ...(value.className !== undefined ? { className: value.className } : {}),
          ...(value.block ? { block: value.block } : {}),
        }),
      )
    },
  },
  {
    name: "content.blocks.remove",
    description: "Remove one block from a blocks-format entry by its block key.",
    capability: "content:edit_own",
    input: blockKeyInput,
    run: async (ctx, input) => {
      const value = input as { id: string; key: string }
      return editBlocks(ctx, value.id, (blocks) => removeBlock(blocks, value.key))
    },
  },
  {
    name: "content.blocks.move",
    description: "Move one block before, after or inside another block in a blocks-format entry.",
    capability: "content:edit_own",
    input: blockKeyInput.extend({
      targetKey: z.string().min(1).max(64).optional(),
      position: blockPosition.optional(),
    }),
    run: async (ctx, input) => {
      const value = input as {
        id: string
        key: string
        targetKey?: string
        position?: "before" | "after" | "inside-start" | "inside-end"
      }
      return editBlocks(ctx, value.id, (blocks) =>
        moveBlock(blocks, {
          key: value.key,
          ...(value.targetKey ? { targetKey: value.targetKey } : {}),
          ...(value.position ? { position: value.position } : {}),
        }),
      )
    },
  },
  {
    name: "content.publish",
    description: "Publish an entry.",
    capability: "content:publish_own",
    input: idInput,
    run: async (ctx, input) => publishEntry(ctx, (input as { id: string }).id),
  },
  {
    name: "content.unpublish",
    description: "Unpublish a live entry back to draft.",
    capability: "content:publish_own",
    input: idInput,
    run: async (ctx, input) => unpublishEntry(ctx, (input as { id: string }).id),
  },
  {
    name: "search.query",
    description: "Search published content with the site's FTS index.",
    capability: "content:read",
    input: searchInputSchema,
    run: async (ctx, input) => searchEntries(ctx, input as z.input<typeof searchInputSchema>),
  },
  {
    name: "media.list",
    description: "List media library files with optional type, month and search filters.",
    capability: "media:upload",
    input: mediaListSchema,
    run: async (ctx, input) => listMedia(ctx, input as z.input<typeof mediaListSchema>),
  },
  {
    name: "media.get",
    description: "Get one media item including its URL, alt text and metadata.",
    capability: "media:upload",
    input: z.object({ id: z.string().min(1).max(64) }),
    run: async (ctx, input) => getMedia(ctx, (input as { id: string }).id),
  },
  {
    name: "media.generate",
    description:
      "Generate images from a text prompt with the AI provider and add them to the library.",
    capability: "ai:use",
    input: imageGenerateSchema,
    run: async (ctx, input) => generateImage(ctx, input as z.input<typeof imageGenerateSchema>),
  },
  {
    name: "media.edit",
    description: "Edit an existing media image with a prompt and add the result to the library.",
    capability: "ai:use",
    input: imageEditSchema.extend({ mediaId: z.string().min(1).max(64) }),
    run: async (ctx, input) => {
      const { mediaId, ...patch } = input as z.infer<typeof imageEditSchema> & { mediaId: string }
      return editImage(ctx, mediaId, patch)
    },
  },
  {
    name: "media.uploadFromUrl",
    description: "Import a public image URL into the media library.",
    capability: "media:upload",
    input: mediaFromUrlSchema,
    run: async (ctx, input) => uploadMediaFromUrl(ctx, input as z.input<typeof mediaFromUrlSchema>),
  },
  {
    name: "media.updateMeta",
    description: "Update a media item's alt text, title, caption or description.",
    capability: "media:upload",
    input: mediaUpdateSchema.extend({ id: z.string().min(1).max(64) }),
    run: async (ctx, input) => {
      const { id, ...patch } = input as z.infer<typeof mediaUpdateSchema> & { id: string }
      return updateMedia(ctx, id, patch)
    },
  },
  {
    name: "taxonomies.list",
    description: "List taxonomies (categories, tags and custom taxonomies) on the site.",
    capability: "content:read",
    input: z.object({}),
    run: async (ctx) => listTaxonomies(ctx),
  },
  {
    name: "taxonomies.listTerms",
    description: "List terms of a taxonomy (for example categories or tags).",
    capability: "content:read",
    input: z.object({ taxonomy: z.string().min(1).max(64) }),
    run: async (ctx, input) => listTerms(ctx, (input as { taxonomy: string }).taxonomy),
  },
  {
    name: "terms.create",
    description: "Create a term in a taxonomy.",
    capability: "taxonomies:manage",
    input: z.object({ taxonomy: z.string().min(1).max(64), ...termCreateSchema.shape }),
    run: async (ctx, input) => {
      const { taxonomy, ...term } = input as { taxonomy: string } & z.input<typeof termCreateSchema>
      return createTerm(ctx, taxonomy, term)
    },
  },
  {
    name: "terms.assign",
    description: "Replace an entry's terms in one taxonomy with the given term ids.",
    capability: "taxonomies:assign",
    input: z.object({
      entryId: z.string().min(1).max(64),
      taxonomy: z.string().min(1).max(64),
      termIds: z.array(z.string().min(1).max(64)).max(100),
    }),
    run: async (ctx, input) => {
      const value = input as { entryId: string; taxonomy: string; termIds: string[] }
      return setEntryTerms(ctx, value.entryId, value.taxonomy, value.termIds)
    },
  },
  {
    name: "menus.get",
    description: "List menus and their locations, or read one menu with its item tree.",
    capability: MENU_CAPABILITY,
    input: menuQueryInput,
    run: async (ctx, input) => {
      const value = (input ?? {}) as z.infer<typeof menuQueryInput>
      const locale = value?.locale ?? "en"
      if (value?.menuId) return getMenu(ctx, value.menuId)
      if (value?.location) {
        const locations = await getMenuLocations(ctx, { locale })
        const assigned = locations.locations.find((item) => item.location === value.location)
        return assigned?.menuId ? getMenu(ctx, assigned.menuId) : null
      }
      return {
        menus: await listMenus(ctx),
        locations: (await getMenuLocations(ctx, { locale })).locations,
      }
    },
  },
  {
    name: "menus.set",
    description:
      "Assign a menu to a location and append or replace its link items; creates the menu when the location is empty.",
    capability: MENU_CAPABILITY,
    input: menuSetInput,
    run: async (ctx, input) => {
      const value = input as z.infer<typeof menuSetInput>
      const locations = await getMenuLocations(ctx, { locale: value.locale })
      const assigned = locations.locations.find((item) => item.location === value.location)
      let menuId = assigned?.menuId ?? null
      if (!menuId) {
        const created = await createMenu(ctx, {
          label: value.label ?? (value.location === "primary" ? "Primary" : "Footer"),
          locale: value.locale,
        })
        await setMenuLocations(ctx, {
          locale: value.locale,
          locations: { [value.location]: created.id },
        })
        menuId = created.id
      } else if (value.label) {
        await updateMenu(ctx, menuId, { label: value.label })
      }
      const targetId: string = menuId
      if (value.replace) {
        const current = await getMenu(ctx, targetId)
        for (const item of current.items) await deleteMenuItem(ctx, targetId, item.id)
      }
      for (const item of value.items) {
        await addMenuItem(ctx, targetId, { kind: "custom", label: item.label, url: item.url })
      }
      return getMenu(ctx, targetId)
    },
  },
  {
    name: "fields.listGroups",
    description: "List custom field groups with their fields and location rules.",
    capability: "schema:manage",
    input: z.object({}),
    run: async (ctx) => listFieldGroups(ctx),
  },
  {
    name: "fields.getGroup",
    description: "Read one custom field group by key.",
    capability: "schema:manage",
    input: z.object({ key: z.string().min(1).max(64) }),
    run: async (ctx, input) => getFieldGroup(ctx, (input as { key: string }).key),
  },
  {
    name: "fields.saveGroup",
    description:
      "Create a custom field group (or update it when key is given) and mirror its fields.",
    capability: "schema:manage",
    input: fieldGroupSaveSchema,
    run: async (ctx, input) => {
      const { key, ...data } = input as z.infer<typeof fieldGroupSaveSchema>
      return key ? updateFieldGroup(ctx, key, data) : createFieldGroup(ctx, data)
    },
  },
  {
    name: "patterns.list",
    description: "List stored section patterns (synced and unsynced).",
    capability: "content:read",
    input: z.object({}),
    run: async (ctx) => listPatterns(ctx),
  },
  {
    name: "patterns.create",
    description: "Create a reusable or synced section pattern from a block array.",
    capability: "patterns:manage",
    input: patternCreateSchema,
    run: async (ctx, input) => createPattern(ctx, input as z.input<typeof patternCreateSchema>),
  },
  {
    name: "patterns.duplicate",
    description: "Duplicate a stored pattern as <title> copy.",
    capability: "patterns:manage",
    input: idInput,
    run: async (ctx, input) => duplicatePattern(ctx, (input as { id: string }).id),
  },

  {
    name: "providers.list",
    description:
      "List provider contracts with their mode, operations, registered providers and active provider.",
    capability: "settings:manage",
    input: z.object({}),
    run: async (ctx) => listProviders(ctx),
  },
  {
    name: "providers.describe",
    description: "Describe one provider contract's operation input and output JSON schemas.",
    capability: "settings:manage",
    input: z.object({ contract: z.string().min(1).max(100) }),
    run: async (ctx, input) => describeProvider(ctx, (input as { contract: string }).contract),
  },
  {
    name: "definitions.draft",
    description:
      "Propose a definition body as a pending changeset; it is never activated automatically.",
    capability: "settings:manage",
    input: z.record(z.string(), z.unknown()),
    run: async (ctx, input) => {
      const value = input as Record<string, unknown>
      const wrapped =
        value.body &&
        typeof value.body === "object" &&
        !("id" in value) &&
        !("collections" in value)
      const payload = wrapped ? (value.body as Record<string, unknown>) : value
      const target = wrapped && typeof value.target === "string" ? value.target : undefined
      return proposeChangeset(
        { ...ctx, ai: true },
        { kind: "definition", target, payload, source: "ai" },
      )
    },
  },
  {
    name: "changesets.list",
    description: "List pending and decided changesets in the Inbox.",
    capability: "settings:manage",
    input: z.object({
      status: z.enum(["pending", "merged", "rejected", "reverted"]).optional(),
      page: z.coerce.number().int().min(1).default(1),
    }),
    run: async (ctx, input) =>
      listChangesets({ ...ctx, ai: true }, input as { status?: string; page?: number }),
  },
  {
    name: "seo.get",
    description: "Read the search metadata saved on an entry.",
    capability: "content:read",
    input: idInput,
    run: async (ctx, input) => {
      const entry = await getEntry(ctx, (input as { id: string }).id)
      return seoOf(entry.data as Record<string, unknown>)
    },
  },
  {
    name: "seo.update",
    description:
      "Replace an entry's search metadata (title, description, canonical, robots, social).",
    capability: "content:edit_own",
    input: z.object({ id: z.string().min(1).max(64), seo: entrySeoSchema }),
    run: async (ctx, input) => {
      const value = input as { id: string; seo: unknown }
      return updateEntry(ctx, value.id, { data: { seo: value.seo } })
    },
  },
  {
    name: "seo.analyze",
    description:
      "Run the on-page checks (focus keyphrase, length, links, alt text, readability) on an entry.",
    capability: "content:read",
    input: idInput,
    run: async (ctx, input) => {
      const entry = await getEntry(ctx, (input as { id: string }).id)
      const seo = seoOf(entry.data as Record<string, unknown>)
      return analyzeSeo({
        title: entry.title,
        description: seo.description,
        keyphrase: seo.focusKeyphrase,
        slug: entry.slug,
        body: typeof entry.content === "string" ? entry.content : "",
      })
    },
  },
  {
    name: "seo.listRedirects",
    description: "List redirect rules with their match type, status code and hit count.",
    capability: "settings:manage",
    input: z.object({}),
    run: async (ctx) => listRedirects(ctx),
  },
  {
    name: "seo.createRedirect",
    description: "Create a redirect rule (exact, contains, startsWith, endsWith or regex).",
    capability: "settings:manage",
    input: redirectInputSchema,
    run: async (ctx, input) => createRedirect(ctx, input as z.input<typeof redirectInputSchema>),
  },
  {
    name: "seo.list404",
    description: "List the most recent 404 misses with hit counts.",
    capability: "settings:manage",
    input: z.object({}),
    run: async (ctx) => listNotFound(ctx),
  },
  {
    name: "widgets.list",
    description: "List widget areas with their width, revision and widget blocks.",
    capability: WIDGET_CAPABILITY,
    input: z.object({}),
    run: async (ctx) => listWidgetAreas(ctx),
  },
  {
    name: "widgets.set",
    description: "Replace one widget area's blocks; revision must match the current area revision.",
    capability: WIDGET_CAPABILITY,
    input: z.object({
      area: z
        .string()
        .regex(/^[a-z_][a-z0-9-]*$/)
        .max(64),
      widgets: z.array(z.unknown()).max(100),
      revision: z.number().int().min(1),
    }),
    run: async (ctx, input) => {
      const { area, widgets, revision } = input as {
        area: string
        widgets: unknown[]
        revision: number
      }
      return replaceWidgetArea(ctx, area, { widgets }, String(revision))
    },
  },
]

export function availableTools(ctx: ServiceContext): AiTool[] {
  if (!ctx.user) return []
  const subject = { id: ctx.user.id, capabilities: ctx.user.capabilities }
  return AI_TOOLS.filter((tool) => can(subject, tool.capability))
}

export function toolSchema(tool: AiTool): {
  name: string
  description: string
  inputSchema: unknown
} {
  const schema = z.toJSONSchema(tool.input) as Record<string, unknown>
  delete schema.$schema
  return { name: tool.name, description: tool.description, inputSchema: schema }
}

export async function callTool(ctx: ServiceContext, name: string, args: unknown): Promise<unknown> {
  const tool = AI_TOOLS.find((candidate) => candidate.name === name)
  if (!tool) throw new ServiceError(404, "TOOL_NOT_FOUND", `Unknown tool: ${name}`)
  requireCan(ctx, tool.capability)
  const parsed = parseInput(tool.input, args ?? {})
  const aiContext = { ...ctx, ai: true }
  return await tool.run(aiContext, parsed as never)
}
