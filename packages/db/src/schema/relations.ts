import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { timestamps } from "./shared.ts"

export const relations = sqliteTable(
  "relations",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    parentCollection: text("parent_collection").notNull(),
    childCollection: text("child_collection").notNull(),
    parentLabel: text("parent_label").notNull(),
    parentLabelSingular: text("parent_label_singular").notNull(),
    childLabel: text("child_label").notNull(),
    childLabelSingular: text("child_label_singular").notNull(),
    maxChildrenPerParent: integer("max_children_per_parent"),
    maxParentsPerChild: integer("max_parents_per_child"),
    ...timestamps(),
  },
  (table) => [uniqueIndex("relations_slug_unique").on(table.slug)],
)

export const relationLinks = sqliteTable(
  "relation_links",
  {
    relationId: text("relation_id")
      .notNull()
      .references(() => relations.id, { onDelete: "cascade" }),
    parentGroup: text("parent_group").notNull(),
    childGroup: text("child_group").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps(),
  },
  (table) => [
    primaryKey({ columns: [table.relationId, table.parentGroup, table.childGroup] }),
    index("relation_links_parent_idx").on(table.parentGroup),
    index("relation_links_child_idx").on(table.childGroup),
  ],
)

export type Relation = typeof relations.$inferSelect
export type NewRelation = typeof relations.$inferInsert
export type RelationLink = typeof relationLinks.$inferSelect
export type NewRelationLink = typeof relationLinks.$inferInsert
