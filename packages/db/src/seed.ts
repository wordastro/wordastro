import type { Database } from "@wa/platform"
import { z } from "zod"
import { entries } from "./schema/entries.ts"
import { collections, fields, options, taxonomies, terms } from "./schema/index.ts"
import { nowIso, ulid } from "./ulid.ts"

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
  })
  .catchall(z.unknown())

export const seedSchema = z
  .object({
    version: z.string().default("1"),
    collections: z.array(collectionSchema).default([]),
    fields: z.array(fieldSchema).default([]),
    taxonomies: z.array(taxonomySchema).default([]),
    terms: z.array(termSchema).default([]),
    content: z.record(z.string(), z.array(entrySchema)).default({}),
    options: z.record(z.string(), z.unknown()).default({}),
  })
  .catchall(z.unknown())

export type SeedInput = z.input<typeof seedSchema>
export type SeedData = z.output<typeof seedSchema>

export interface SeedResult {
  collections: number
  fields: number
  taxonomies: number
  terms: number
  entries: number
  options: number
}

/**
 * Inserts the documented seed sections (docs/03 §12). Other sections are
 * accepted but ignored for now; this keeps older seed files loadable.
 */
export async function seed(db: Database, input: SeedInput): Promise<SeedResult> {
  const data = seedSchema.parse(input)
  const now = nowIso()
  const result: SeedResult = {
    collections: 0,
    fields: 0,
    taxonomies: 0,
    terms: 0,
    entries: 0,
    options: 0,
  }

  const collectionIds = new Map<string, string>()
  for (const item of data.collections) {
    const id = item.id ?? ulid()
    collectionIds.set(item.slug, id)
    await db.client.insert(collections).values({
      id,
      slug: item.slug,
      label: item.label,
      labelSingular: item.labelSingular,
      description: item.description ?? null,
      icon: item.icon ?? null,
      supports: item.supports ?? [],
      hierarchical: item.hierarchical ?? false,
      routable: item.routable ?? true,
      urlPattern: item.urlPattern ?? null,
      hasArchive: item.hasArchive ?? null,
      hidden: item.hidden ?? false,
      group: item.group ?? null,
      sortOrder: item.sortOrder ?? 0,
      commentsEnabled: item.commentsEnabled ?? false,
      editLocking: item.editLocking ?? true,
      titleField: item.titleField ?? null,
      dateField: item.dateField ?? null,
      adminConfig: item.adminConfig ?? null,
      active: item.active ?? true,
      showInRest: item.showInRest ?? true,
      restBase: item.restBase ?? null,
      deleteWithUser: item.deleteWithUser ?? false,
      labels: item.labels ?? null,
      source: item.source ?? "seed",
      createdAt: now,
      updatedAt: now,
    })
    result.collections += 1
  }

  for (const item of data.fields) {
    const collectionId =
      item.collectionId ??
      (item.collectionSlug ? (collectionIds.get(item.collectionSlug) ?? null) : null)
    await db.client.insert(fields).values({
      id: item.id ?? ulid(),
      collectionId,
      owner: item.owner ?? null,
      groupId: item.groupId ?? null,
      slug: item.slug,
      label: item.label,
      instructions: item.instructions ?? null,
      type: item.type,
      required: item.required ?? false,
      unique: item.unique ?? false,
      defaultValue: item.defaultValue ?? null,
      validation: item.validation ?? null,
      widget: item.widget ?? null,
      options: item.options ?? null,
      conditional: item.conditional ?? null,
      searchable: item.searchable ?? false,
      indexed: item.indexed ?? false,
      translatable: item.translatable ?? true,
      sortOrder: item.sortOrder ?? 0,
      wrapper: item.wrapper ?? null,
      createdAt: now,
      updatedAt: now,
    })
    result.fields += 1
  }

  for (const item of data.taxonomies) {
    await db.client.insert(taxonomies).values({
      name: item.name,
      label: item.label,
      labelSingular: item.labelSingular,
      description: item.description ?? null,
      hierarchical: item.hierarchical ?? false,
      collections: item.collections ?? [],
      public: item.public ?? true,
      active: item.active ?? true,
      showUi: item.showUi ?? true,
      showInMenu: item.showInMenu ?? true,
      showInRest: item.showInRest ?? true,
      restBase: item.restBase ?? null,
      showTagcloud: item.showTagcloud ?? false,
      showInQuickEdit: item.showInQuickEdit ?? true,
      showAdminColumn: item.showAdminColumn ?? false,
      rewriteSlug: item.rewriteSlug ?? null,
      labels: item.labels ?? null,
      locale: item.locale ?? "en",
      translationGroup: item.translationGroup ?? item.name,
      source: item.source ?? "seed",
      createdAt: now,
      updatedAt: now,
    })
    result.taxonomies += 1
  }

  const termIds = new Map<string, string>()
  for (const item of data.terms) {
    const id = item.id ?? ulid()
    termIds.set(`${item.taxonomy}:${item.slug}`, id)
  }
  for (const item of data.terms) {
    const id = termIds.get(`${item.taxonomy}:${item.slug}`) ?? ulid()
    const parentId = item.parentSlug
      ? (termIds.get(`${item.taxonomy}:${item.parentSlug}`) ?? null)
      : null
    await db.client.insert(terms).values({
      id,
      taxonomy: item.taxonomy,
      slug: item.slug,
      label: item.label,
      description: item.description ?? null,
      parentId,
      sortOrder: item.sortOrder ?? 0,
      locale: item.locale ?? "en",
      translationGroup: item.translationGroup ?? id,
      count: item.count ?? 0,
      data: item.data ?? null,
      createdAt: now,
      updatedAt: now,
    })
    result.terms += 1
  }

  for (const [collectionSlug, items] of Object.entries(data.content)) {
    const entryIds = new Map<string, string>()
    for (const item of items) entryIds.set(item.slug, item.id ?? ulid())
    for (const item of items) {
      const id = entryIds.get(item.slug) ?? ulid()
      const hasMarkdown = typeof item.contentMarkdown === "string"
      await db.client.insert(entries).values({
        id,
        collection: collectionSlug,
        slug: item.slug,
        status: item.status ?? "draft",
        title: item.title ?? null,
        excerpt: item.excerpt ?? null,
        content: hasMarkdown ? item.contentMarkdown : (item.content ?? null),
        contentFormat: hasMarkdown ? "markdown" : "blocks",
        data: item.data ?? null,
        authorId: item.authorId ?? null,
        primaryBylineId: null,
        parentId: item.parentSlug ? (entryIds.get(item.parentSlug) ?? null) : null,
        menuOrder: item.menuOrder ?? 0,
        template: item.template ?? null,
        postFormat: item.postFormat ?? "standard",
        featuredMediaId: item.featuredMediaId ?? null,
        password: null,
        commentStatus: "open",
        sticky: item.sticky ?? false,
        locale: item.locale ?? "en",
        translationGroup: item.translationGroup ?? id,
        version: 1,
        liveRevisionId: null,
        draftRevisionId: null,
        publishedAt: item.publishedAt ?? null,
        scheduledAt: item.scheduledAt ?? null,
        deletedAt: null,
        wordCount: 0,
        readingTime: 0,
        createdAt: now,
        updatedAt: now,
      })
      result.entries += 1
    }
  }

  for (const [key, value] of Object.entries(data.options)) {
    await db.client.insert(options).values({ key, value, autoload: true })
    result.options += 1
  }

  return result
}
