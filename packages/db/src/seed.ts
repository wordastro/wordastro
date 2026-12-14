import type { Database } from "@wa/platform"
import { eq } from "drizzle-orm"
import { entries } from "./schema/entries.ts"
import { collections, fields, options, taxonomies, terms } from "./schema/index.ts"
import { type SeedInput, seedSchema } from "./seed-schema.ts"
import { nowIso, ulid } from "./ulid.ts"

export { type SeedData, type SeedInput, seedSchema } from "./seed-schema.ts"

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
    await db.client
      .insert(collections)
      .values({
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
      .onConflictDoNothing()
    // A core collection (bootstrap) may already exist; fields attach to the stored one.
    const [stored] = await db.client
      .select({ id: collections.id })
      .from(collections)
      .where(eq(collections.slug, item.slug))
    collectionIds.set(item.slug, stored?.id ?? id)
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
    await db.client
      .insert(taxonomies)
      .values({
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
      .onConflictDoNothing()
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
    await db.client
      .insert(terms)
      .values({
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
      .onConflictDoNothing()
    result.terms += 1
  }

  for (const [collectionSlug, items] of Object.entries(data.content)) {
    const entryIds = new Map<string, string>()
    for (const item of items) entryIds.set(item.slug, item.id ?? ulid())
    for (const item of items) {
      const id = entryIds.get(item.slug) ?? ulid()
      // Exported blocks entries carry both; their JSON `content` wins so import stays lossless.
      const hasMarkdown = typeof item.contentMarkdown === "string" && item.content == null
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
    await db.client.insert(options).values({ key, value, autoload: true }).onConflictDoNothing()
    result.options += 1
  }

  return result
}
