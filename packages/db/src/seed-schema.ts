import { z } from "zod"

const idSchema = z.string().min(1)

const collectionSchema = z
  .object({
    id: idSchema.optional(),
    slug: z.string().regex(/^[a-z][a-z0-9_]{0,62}$/),
    label: z.string().min(1),
    labelSingular: z.string().min(1),
    description: z.string().optional(),
    icon: z.string().optional(),
    supports: z.array(z.string()).optional(),
    hierarchical: z.boolean().optional(),
    routable: z.boolean().optional(),
    urlPattern: z.string().optional(),
    hasArchive: z.string().optional(),
    hidden: z.boolean().optional(),
    group: z.string().optional(),
    sortOrder: z.number().int().optional(),
    commentsEnabled: z.boolean().optional(),
    editLocking: z.boolean().optional(),
    titleField: z.string().optional(),
    dateField: z.string().optional(),
    adminConfig: z.record(z.string(), z.unknown()).optional(),
    active: z.boolean().optional(),
    showInRest: z.boolean().optional(),
    restBase: z.string().optional(),
    deleteWithUser: z.boolean().optional(),
    labels: z.record(z.string(), z.unknown()).optional(),
    source: z.string().optional(),
  })
  .catchall(z.unknown())

const fieldSchema = z
  .object({
    id: idSchema.optional(),
    collectionSlug: z.string().optional(),
    collectionId: z.string().optional(),
    owner: z.string().optional(),
    groupId: z.string().optional(),
    slug: z.string().regex(/^[a-z][a-z0-9_]*$/),
    label: z.string().min(1),
    instructions: z.string().optional(),
    type: z.string().min(1),
    required: z.boolean().optional(),
    unique: z.boolean().optional(),
    defaultValue: z.unknown().optional(),
    validation: z.record(z.string(), z.unknown()).optional(),
    widget: z.string().optional(),
    options: z.record(z.string(), z.unknown()).optional(),
    conditional: z.unknown().optional(),
    searchable: z.boolean().optional(),
    indexed: z.boolean().optional(),
    translatable: z.boolean().optional(),
    sortOrder: z.number().int().optional(),
    wrapper: z.record(z.string(), z.unknown()).optional(),
  })
  .catchall(z.unknown())

const taxonomySchema = z
  .object({
    name: z.string().regex(/^[a-z][a-z0-9_]*$/),
    label: z.string().min(1),
    labelSingular: z.string().min(1),
    description: z.string().optional(),
    hierarchical: z.boolean().optional(),
    collections: z.array(z.string()).optional(),
    public: z.boolean().optional(),
    active: z.boolean().optional(),
    showUi: z.boolean().optional(),
    showInMenu: z.boolean().optional(),
    showInRest: z.boolean().optional(),
    restBase: z.string().optional(),
    showTagcloud: z.boolean().optional(),
    showInQuickEdit: z.boolean().optional(),
    showAdminColumn: z.boolean().optional(),
    rewriteSlug: z.string().optional(),
    labels: z.record(z.string(), z.unknown()).optional(),
    locale: z.string().optional(),
    translationGroup: z.string().optional(),
    source: z.string().optional(),
  })
  .catchall(z.unknown())

const termSchema = z
  .object({
    id: idSchema.optional(),
    taxonomy: z.string().min(1),
    slug: z.string().min(1),
    label: z.string().min(1),
    description: z.string().optional(),
    parentSlug: z.string().optional(),
    sortOrder: z.number().int().optional(),
    locale: z.string().optional(),
    translationGroup: z.string().optional(),
    count: z.number().int().optional(),
    data: z.record(z.string(), z.unknown()).optional(),
  })
  .catchall(z.unknown())

const entrySchema = z
  .object({
    id: idSchema.optional(),
    slug: z.string().min(1),
    title: z.string().optional(),
    excerpt: z.string().optional(),
    status: z
      .enum(["draft", "pending", "published", "scheduled", "private", "archived"])
      .optional(),
    content: z.unknown().optional(),
    contentMarkdown: z.string().optional(),
    data: z.record(z.string(), z.unknown()).optional(),
    publishedAt: z.string().optional(),
    scheduledAt: z.string().optional(),
    template: z.string().optional(),
    postFormat: z.string().optional(),
    locale: z.string().optional(),
    translationGroup: z.string().optional(),
    authorId: z.string().optional(),
    featuredMediaId: z.string().optional(),
    parentSlug: z.string().optional(),
    menuOrder: z.number().int().optional(),
    sticky: z.boolean().optional(),
    terms: z
      .array(
        z.object({
          taxonomy: z.string().min(1),
          slug: z.string().min(1),
          locale: z.string().optional(),
        }),
      )
      .optional(),
  })
  .catchall(z.unknown())

const menuItemSchema: z.ZodType<{
  label: string
  url?: string
  kind?: string
  target?: string
  titleAttr?: string
  cssClasses?: string
  rel?: string
  description?: string
  data?: Record<string, unknown>
  sortOrder?: number
  children?: unknown[]
}> = z.lazy(() =>
  z.object({
    label: z.string().min(1),
    url: z.string().optional(),
    kind: z.string().optional(),
    target: z.string().optional(),
    titleAttr: z.string().optional(),
    cssClasses: z.string().optional(),
    rel: z.string().optional(),
    description: z.string().optional(),
    data: z.record(z.string(), z.unknown()).optional(),
    sortOrder: z.number().int().optional(),
    children: z.array(menuItemSchema).optional(),
  }),
)

const menuSchema = z.object({
  id: idSchema.optional(),
  name: z.string().min(1),
  label: z.string().min(1),
  locale: z.string().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  locations: z.array(z.string()).optional(),
  items: z.array(menuItemSchema).default([]),
})

const fieldGroupSchema = z
  .object({
    key: z.string().min(1).optional(),
    title: z.string().min(1),
    active: z.boolean().optional(),
    location: z.unknown().optional(),
    fields: z.unknown().optional(),
    settings: z.record(z.string(), z.unknown()).optional(),
    menuOrder: z.number().int().optional(),
    status: z.string().optional(),
    source: z.string().optional(),
  })
  .passthrough()

const patternSchema = z
  .object({
    slug: z.string().min(1),
    title: z.string().min(1),
    description: z.string().optional(),
    keywords: z.array(z.string()).optional(),
    categories: z.array(z.string()).optional(),
    content: z.unknown(),
    synced: z.boolean().optional(),
    source: z.string().optional(),
  })
  .passthrough()

const templateSchema = z
  .object({
    theme: z.string().default("twentyfive"),
    slug: z.string().min(1),
    title: z.string().min(1),
    description: z.string().optional(),
    content: z.unknown(),
    status: z.string().optional(),
    source: z.string().optional(),
    revision: z.number().int().optional(),
  })
  .passthrough()

const templatePartSchema = templateSchema.extend({ area: z.string().optional() })

export const seedSchema = z
  .object({
    version: z.string().default("1"),
    collections: z.array(collectionSchema).default([]),
    fields: z.array(fieldSchema).default([]),
    taxonomies: z.array(taxonomySchema).default([]),
    terms: z.array(termSchema).default([]),
    menus: z.array(menuSchema).default([]),
    fieldGroups: z.array(fieldGroupSchema).default([]),
    patterns: z.array(patternSchema).default([]),
    templates: z.array(templateSchema).default([]),
    templateParts: z.array(templatePartSchema).default([]),
    content: z.record(z.string(), z.array(entrySchema)).default({}),
    options: z.record(z.string(), z.unknown()).default({}),
  })
  .catchall(z.unknown())

export type SeedInput = z.input<typeof seedSchema>
export type SeedData = z.output<typeof seedSchema>
