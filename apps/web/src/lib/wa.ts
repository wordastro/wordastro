// The one platform, hook engine and API app per process (or isolate), shared by
// the Astro pages and the `/wa-api` Hono app so both see the same cache.

import { configureNavigation } from "@wa/blocks"
import { configureContent, registerCachePurge, resolveMenuRef } from "@wa/content"
import { createApp, createAuthRuntime, createLazyApp, HookEngine, seedSiteDesign } from "@wa/core"
import { ensureCoreContent, entries, migrate, type SeedInput, seed } from "@wa/db"
import example from "@wa/db/seeds/example.json"
import type { Platform } from "@wa/platform"
import config from "../../wa.config"
import { renderEntryMarkdown } from "./markdown"
import { useBundledStylesheets } from "./style"

async function runtimeEnv(): Promise<Record<string, unknown>> {
  if (config.platform.kind !== "cloudflare") return process.env
  const mod = (await import(/* @vite-ignore */ "cloudflare:workers")) as {
    env?: Record<string, unknown>
  }
  return mod.env ?? {}
}

/** Dev and e2e only: `WA_SEED=1` loads the example content into an empty database. */
async function seedIfRequested(platform: Platform, env: Record<string, unknown>): Promise<void> {
  if (env.WA_SEED !== "1") return
  // Core collections exist after the bootstrap, so "empty" means no entries yet.
  const [existing] = await platform.db.client.select({ id: entries.id }).from(entries).limit(1)
  if (existing) return
  console.info("WA_SEED=1: loading the example content into the empty database")
  await seed(platform.db, example as SeedInput)
  await seedSiteDesign(platform.db)
}

async function build() {
  useBundledStylesheets()
  const factory = config.platform
  const env = await runtimeEnv()
  if (factory.kind !== "cloudflare") {
    const { mkdir } = await import("node:fs/promises")
    await mkdir("./data/uploads", { recursive: true })
  }
  const platform = (await factory.create(
    factory.kind === "cloudflare" ? env : undefined,
  )) as Platform
  await migrate(platform.db)
  await ensureCoreContent(platform.db)
  await seedIfRequested(platform, env)
  const hooks = new HookEngine()
  if (platform.features.cache) registerCachePurge(hooks, platform.cache)
  // One auth runtime shared by the API app and the admin pages' session checks.
  const auth = createAuthRuntime(platform, config.siteUrl)
  const app = createApp(platform, factory.kind, { siteUrl: config.siteUrl, hooks, auth })
  return { platform, hooks, app, auth }
}

export const getWa = createLazyApp(build)

configureContent(async () => (await getWa()).platform, { renderMarkdown: renderEntryMarkdown })
configureNavigation((ref) => resolveMenuRef(ref))
