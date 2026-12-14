import { jobs, MIGRATIONS_TABLE, migrations, options, plugins } from "@wa/db"
import { count, eq, sql } from "drizzle-orm"
import { sqliteTable, text } from "drizzle-orm/sqlite-core"
import pkg from "../../package.json" with { type: "json" }
import { msg } from "../msg.ts"
import { requireCan, type ServiceContext } from "./context.ts"

const waMigrations = sqliteTable(MIGRATIONS_TABLE, { id: text("id").primaryKey() })

export type HealthStatus = "good" | "recommended" | "critical"

export interface HealthCheck {
  id: string
  label: string
  status: HealthStatus
  category: "security" | "performance" | "info"
  description: string
}

export interface SiteHealthInfo {
  profile: string
  runtime: string
  database: string
  storage: string
  cache: string
  activePlugins: number
  appVersion: string
}

export interface SiteHealth {
  checks: HealthCheck[]
  info: SiteHealthInfo
}

/** What the host knows and the platform does not expose. */
export interface SiteHealthEnv {
  profile: string
  siteUrl?: string
}

// shortcut: the platform does not report adapter kinds, so they follow the profile; add a
// `kind` to each port when a profile can mix adapters in ways that matter here.
const KINDS: Record<string, Pick<SiteHealthInfo, "database" | "storage" | "cache">> = {
  cloudflare: { database: "Cloudflare D1", storage: "Cloudflare R2", cache: "Workers KV" },
}
const NODE_KINDS = {
  database: msg("SQLite (libSQL)"),
  storage: msg("Local disk or S3"),
  cache: msg("Memory or SQLite"),
}

function runtimeVersion(): string {
  const agent = (globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent
  return agent || "unknown"
}

const check = (
  id: string,
  label: string,
  status: HealthStatus,
  category: HealthCheck["category"],
  description: string,
): HealthCheck => ({ id, label, status, category, description })

function httpsCheck(siteUrl: string | undefined): HealthCheck {
  const label = msg("HTTPS and site URL")
  if (!siteUrl) {
    return check(
      "https",
      label,
      "recommended",
      "security",
      msg("No site URL is configured; links follow the request origin."),
    )
  }
  if (siteUrl.startsWith("https://")) {
    return check("https", label, "good", "security", msg("The site URL uses HTTPS."))
  }
  const local = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(siteUrl)
  return local
    ? check(
        "https",
        label,
        "recommended",
        "security",
        msg("The site URL is a local address without HTTPS."),
      )
    : check("https", label, "critical", "security", msg("Your website does not use HTTPS."))
}

/** Site Health (docs/06 §10.4): checks measurable today plus the Info tab; never returns secret values. */
export async function siteHealth(ctx: ServiceContext, env: SiteHealthEnv): Promise<SiteHealth> {
  requireCan(ctx, "settings:manage")
  const { platform } = ctx
  const db = platform.db.client
  const checks: HealthCheck[] = [httpsCheck(env.siteUrl)]

  const keys = await platform.secrets.encryptionKeys().catch(() => [] as readonly string[])
  checks.push(
    keys.length > 0
      ? check(
          "encryption_key",
          msg("Encryption key"),
          "good",
          "security",
          msg("An encryption key is set."),
        )
      : check(
          "encryption_key",
          msg("Encryption key"),
          "critical",
          "security",
          msg("WA_ENCRYPTION_KEY is not set."),
        ),
  )

  const applied = await db.select({ id: waMigrations.id }).from(waMigrations)
  const done = new Set(applied.map((row) => row.id))
  const pending = migrations.filter((migration) => !done.has(migration.id)).length
  checks.push(
    pending === 0
      ? check(
          "migrations",
          msg("Database migrations"),
          "good",
          "security",
          msg("All migrations are applied."),
        )
      : check(
          "migrations",
          msg("Database migrations"),
          "critical",
          "security",
          `${pending} migrations are pending.`,
        ),
  )

  const fts = await db
    .all(sql`select rowid from wa_fts where wa_fts match 'probe' limit 1`)
    .then(() => true)
    .catch(() => false)
  checks.push(
    fts
      ? check(
          "fts5",
          msg("Full-text search (FTS5)"),
          "good",
          "performance",
          msg("FTS5 is available."),
        )
      : check(
          "fts5",
          msg("Full-text search (FTS5)"),
          "critical",
          "performance",
          msg("FTS5 is not available; search will not work."),
        ),
  )

  const [blog] = await db
    .select({ value: options.value })
    .from(options)
    .where(eq(options.key, "site:blog_public"))
  const blocked = blog?.value === 0 || blog?.value === false || blog?.value === "0"
  checks.push(
    blocked
      ? check(
          "search_engines",
          msg("Search engine visibility"),
          "recommended",
          "info",
          msg("Search engines are asked not to index this site."),
        )
      : check(
          "search_engines",
          msg("Search engine visibility"),
          "good",
          "info",
          msg("Search engines may index this site."),
        ),
  )

  const [failed] = await db.select({ n: count() }).from(jobs).where(eq(jobs.status, "failed"))
  const failedJobs = failed?.n ?? 0
  checks.push(
    failedJobs === 0
      ? check(
          "failed_jobs",
          msg("Scheduled actions"),
          "good",
          "performance",
          msg("No failed jobs."),
        )
      : check(
          "failed_jobs",
          msg("Scheduled actions"),
          "recommended",
          "performance",
          `${failedJobs} jobs failed.`,
        ),
  )

  checks.push(
    platform.features.storage
      ? check(
          "storage",
          msg("Media storage"),
          "good",
          "performance",
          msg("Object storage is configured."),
        )
      : check(
          "storage",
          msg("Media storage"),
          "critical",
          "performance",
          msg("No object storage is configured; uploads will fail."),
        ),
  )

  const [active] = await db.select({ n: count() }).from(plugins).where(eq(plugins.status, "active"))
  const info: SiteHealthInfo = {
    profile: env.profile,
    runtime: runtimeVersion(),
    ...(KINDS[env.profile] ?? NODE_KINDS),
    activePlugins: active?.n ?? 0,
    appVersion: pkg.version,
  }
  return { checks, info }
}

/** The plain-text report behind "Copy report". */
export function siteHealthReport(health: SiteHealth): string {
  const lines = ["### Status"]
  for (const item of health.checks)
    lines.push(`${item.label}: ${item.status} (${item.description})`)
  lines.push("", "### Info")
  for (const [key, value] of Object.entries(health.info)) lines.push(`${key}: ${value}`)
  return lines.join("\n")
}
