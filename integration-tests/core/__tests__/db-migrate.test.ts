import { MIGRATIONS_TABLE, migrate, migrations } from "@wa/db"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb } from "../../helpers"

const documentedTables = [
  "account",
  "ai_conversations",
  "api_tokens",
  "ai_messages",
  "ai_runs",
  "audit_log",
  "block_types",
  "bylines",
  "cache_tags",
  "collections",
  "comments",
  "component_assets",
  "components",
  "component_versions",
  "edit_locks",
  "email_events",
  "email_log",
  "entries",
  "entry_bylines",
  "entry_terms",
  "field_groups",
  "fields",
  "font_faces",
  "font_families",
  "form_entries",
  "invites",
  "jobs",
  "mcp_activity",
  "media",
  "media_folders",
  "media_usage",
  "menu_items",
  "menu_locations",
  "menus",
  "not_found_log",
  "oauth_clients",
  "oauth_grants",
  "options",
  "patterns",
  "plugin_storage",
  "plugins",
  "privacy_requests",
  "providers",
  "redirects",
  "relation_links",
  "relations",
  "revisions",
  "roles",
  "security_findings",
  "security_lockouts",
  "seo_links",
  "session",
  "smtp_connections",
  "taxonomies",
  "terms",
  "theme_document_revisions",
  "theme_template_parts",
  "theme_templates",
  "translations",
  "trusted_keys",
  "user",
  "user_meta",
  "verification",
  "widget_areas",
  "widgets",
]

async function tableNames(db: TestDb): Promise<Set<string>> {
  const rows = await db.all("SELECT name FROM sqlite_master WHERE type = 'table'")
  return new Set(rows.map((row) => String(row.name)))
}

await describeEachTarget("db migrations", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("creates every documented table from an empty database", async () => {
    db = await open()
    await migrate(db.database)
    const names = await tableNames(db)
    for (const table of documentedTables) expect(names.has(table), table).toBe(true)
    expect(names.has(MIGRATIONS_TABLE)).toBe(true)
  })

  it("is a no-op when run twice", async () => {
    db = await open()
    await migrate(db.database)
    const firstCount = await db.all(`SELECT * FROM ${MIGRATIONS_TABLE}`)
    const firstTables = await tableNames(db)
    await migrate(db.database)
    const secondCount = await db.all(`SELECT * FROM ${MIGRATIONS_TABLE}`)
    const secondTables = await tableNames(db)
    expect(firstCount).toHaveLength(migrations.length)
    expect(secondCount).toHaveLength(migrations.length)
    expect(secondTables.size).toBe(firstTables.size)
  })

  it("creates the hand-written JSON expression index", async () => {
    db = await open()
    await migrate(db.database)
    const rows = await db.all(
      "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND name = ?",
      ["entries_data_json_index"],
    )
    expect(rows).toHaveLength(1)
    expect(String(rows[0]?.sql)).toContain("json_extract")
  })
})
