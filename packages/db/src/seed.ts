import type { Database } from "@wa/platform"
import { and, eq } from "drizzle-orm"
import { entries } from "./schema/entries.ts"
import {
  collections,
  entryTerms,
  fieldGroups,
  fields,
  menuItems,
  menuLocations,
  menus,
  options,
  patterns,
  taxonomies,
  terms,
  themeTemplateParts,
  themeTemplates,
} from "./schema/index.ts"
import { type SeedInput, seedSchema } from "./seed-schema.ts"
import { nowIso, ulid } from "./ulid.ts"

export { type SeedData, type SeedInput, seedSchema } from "./seed-schema.ts"

export interface SeedResult {
  collections: number
  fields: number
  taxonomies: number
  terms: number
  entries: number
  menus: number
  fieldGroups: number
  patterns: number
  templates: number
  templateParts: number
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
    menus: 0,
    fieldGroups: 0,
    patterns: 0,
    templates: 0,
    templateParts: 0,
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

  for (const [collectionSlug, items] of Object.entries(data.content)) {
    for (const item of items) {
      if (!item.terms || item.terms.length === 0) continue
      const [entryRow] = await db.client
        .select({ group: entries.translationGroup })
        .from(entries)
        .where(
          and(
            eq(entries.collection, collectionSlug),
            eq(entries.slug, item.slug),
            eq(entries.locale, item.locale ?? "en"),
          ),
        )
      if (!entryRow) continue
      let order = 0
      for (const term of item.terms) {
        const locale = term.locale ?? item.locale ?? "en"
        const [termRow] = await db.client
          .select({ group: terms.translationGroup })
          .from(terms)
          .where(
            and(
              eq(terms.taxonomy, term.taxonomy),
              eq(terms.slug, term.slug),
              eq(terms.locale, locale),
            ),
          )
        if (!termRow) continue
        await db.client
          .insert(entryTerms)
          .values({
            entryGroup: entryRow.group,
            termGroup: termRow.group,
            taxonomy: term.taxonomy,
            sortOrder: order,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing()
        order += 1
      }
    }
  }

  for (const item of data.fieldGroups) {
    const key = item.key ?? ulid()
    const [existing] = await db.client
      .select({ key: fieldGroups.key })
      .from(fieldGroups)
      .where(eq(fieldGroups.key, key))
    if (existing) continue
    await db.client.insert(fieldGroups).values({
      key,
      title: item.title,
      active: item.active ?? true,
      location: item.location ?? [],
      fields: item.fields ?? [],
      settings: item.settings ?? {},
      menuOrder: item.menuOrder ?? 0,
      status: item.status ?? "publish",
      source: item.source ?? "seed",
      revision: 1,
      createdAt: now,
      updatedAt: now,
    })
    result.fieldGroups += 1
  }

  for (const item of data.patterns) {
    const inserted = await db.client
      .insert(patterns)
      .values({
        id: ulid(),
        slug: item.slug,
        title: item.title,
        description: item.description ?? null,
        keywords: item.keywords ?? null,
        categories: item.categories ?? null,
        content: item.content,
        synced: item.synced ?? false,
        source: item.source ?? "user",
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: patterns.id })
    if (inserted.length > 0) result.patterns += 1
  }

  for (const item of data.templates) {
    const inserted = await db.client
      .insert(themeTemplates)
      .values({
        id: ulid(),
        theme: item.theme,
        slug: item.slug,
        title: item.title,
        description: item.description ?? null,
        content: item.content,
        status: item.status ?? "publish",
        source: item.source ?? "seed",
        revision: item.revision ?? 1,
        modified: now,
        modifiedBy: null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: themeTemplates.id })
    if (inserted.length > 0) result.templates += 1
  }

  for (const item of data.templateParts) {
    const inserted = await db.client
      .insert(themeTemplateParts)
      .values({
        id: ulid(),
        theme: item.theme,
        slug: item.slug,
        area: item.area ?? "custom",
        title: item.title,
        content: item.content,
        status: item.status ?? "publish",
        source: item.source ?? "seed",
        revision: item.revision ?? 1,
        modified: now,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: themeTemplateParts.id })
    if (inserted.length > 0) result.templateParts += 1
  }

  for (const item of data.menus) {
    const [existing] = await db.client
      .select({ id: menus.id })
      .from(menus)
      .where(eq(menus.name, item.name))
    if (existing) continue
    const id = item.id ?? ulid()
    await db.client.insert(menus).values({
      id,
      name: item.name,
      label: item.label,
      locale: item.locale ?? "en",
      translationGroup: id,
      data: item.data ?? null,
      createdAt: now,
      updatedAt: now,
    })
    const insertItems = async (
      list: {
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
      }[],
      parentId: string | null,
    ) => {
      let order = 0
      for (const child of list) {
        const childId = ulid()
        await db.client.insert(menuItems).values({
          id: childId,
          menuId: id,
          parentId,
          sortOrder: child.sortOrder ?? order,
          kind: child.kind ?? (child.url ? "custom" : "custom"),
          label: child.label,
          url: child.url ?? null,
          target: child.target ?? null,
          titleAttr: child.titleAttr ?? null,
          cssClasses: child.cssClasses ?? null,
          rel: child.rel ?? null,
          description: child.description ?? null,
          data: child.data ?? null,
          createdAt: now,
          updatedAt: now,
        })
        order += 1
        if (child.children && child.children.length > 0) {
          await insertItems(child.children as Parameters<typeof insertItems>[0], childId)
        }
      }
    }
    await insertItems(item.items, null)
    for (const location of item.locations ?? []) {
      await db.client
        .insert(menuLocations)
        .values({
          location,
          menuId: id,
          locale: item.locale ?? "en",
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
    }
    result.menus += 1
  }

  for (const [key, value] of Object.entries(data.options)) {
    await db.client.insert(options).values({ key, value, autoload: true }).onConflictDoNothing()
    result.options += 1
  }

  return result
}
