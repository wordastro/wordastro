// The one platform, hook engine and API app per process (or isolate), shared by
// the Astro pages and the `/wa-api` Hono app so both see the same cache.

import {
  configureDefinitionForms,
  configureNavigation,
  configurePatterns,
  configureTemplateComponents,
} from "@wa/blocks"
import { configureContent, registerCachePurge, resolveMenuRef } from "@wa/content"
import {
  configureDesignComponents,
  createApp,
  createAuthRuntime,
  createLazyApp,
  definitionBodySchema,
  HookEngine,
  loadActiveComponents,
  loadPatternBlocks,
  registerProviderOutbox,
  seedSiteDesign,
} from "@wa/core"
import { definitions, ensureCoreContent, entries, migrate, type SeedInput, seed } from "@wa/db"
import example from "@wa/db/seeds/example.json"
import type { Platform } from "@wa/platform"
import { and, eq } from "drizzle-orm"
import config from "../../wa.config"
import { deployedComponent, deployedComponentBlocks } from "./deployed-components"
import { renderEntryMarkdown } from "./markdown"
import { configureMarkdownComponents } from "./markdown-registry"
import { useBundledStylesheets } from "./style"
import { createTemplateComponentRenderer } from "./template-components"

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

let nodeSchedulerStarted = false

function startNodeScheduler(platform: Platform): void {
  if (nodeSchedulerStarted || process.env.VITEST) return
  nodeSchedulerStarted = true
  const timer = setInterval(() => {
    void platform.scheduler.tick(new Date()).catch((error: unknown) => {
      console.error("wa scheduler tick failed:", error)
    })
  }, 60_000)
  timer.unref?.()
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
  registerProviderOutbox(platform)
  if (factory.kind !== "cloudflare") startNodeScheduler(platform)
  configureMarkdownComponents(async () => {
    const active = await loadActiveComponents(platform.db.client).catch(() => [])
    return [
      ...active.map((component) => ({
        name: component.name,
        title: component.label,
        description: component.description ?? undefined,
        fields: component.document.props.map((prop) => ({
          name: prop.name,
          type: prop.type,
          ...(prop.options ? { options: prop.options } : {}),
        })),
      })),
      ...deployedComponentBlocks(),
    ]
  })
  return { platform, hooks, app, auth }
}

export const getWa = createLazyApp(build)

configureContent(async () => (await getWa()).platform, { renderMarkdown: renderEntryMarkdown })
configureNavigation((ref) => resolveMenuRef(ref))
configureDefinitionForms(async (id) => {
  const { platform } = await getWa()
  const [row] = await platform.db.client
    .select({ body: definitions.body })
    .from(definitions)
    .where(and(eq(definitions.pluginId, id), eq(definitions.status, "active")))
    .limit(1)
  if (!row) return null
  const parsed = definitionBodySchema.safeParse(row.body)
  return parsed.success ? parsed.data : null
})
configurePatterns(async (id) => {
  const { platform } = await getWa()
  return await loadPatternBlocks(platform.db, id)
})
let astroContainer: Promise<{
  renderToString: (
    component: never,
    options: { props?: Record<string, unknown>; slots?: Record<string, string> },
  ) => Promise<string>
}> | null = null
configureDesignComponents(() => deployedComponentBlocks())
configureTemplateComponents(async (type, props, slots) => {
  const deployed = deployedComponent(type)
  if (deployed) {
    if (!astroContainer) {
      astroContainer = import("astro/container").then((module) =>
        module.experimental_AstroContainer.create(),
      )
    }
    const container = await astroContainer
    return await container.renderToString(deployed.component as never, { props, slots })
  }
  const { platform } = await getWa()
  const render = createTemplateComponentRenderer(await loadActiveComponents(platform.db.client))
  return render(type, props, slots)
})
