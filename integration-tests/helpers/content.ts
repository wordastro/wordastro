// Content layer setup: migrated target DB, example seed, an admin context and
// `@wa/content` pointed at the test platform.
import { readFileSync } from "node:fs"
import { configureContent, registerCachePurge } from "@wa/content"
import { HookEngine, providerRegistryFor, ROLE_CAPABILITIES, type ServiceContext } from "@wa/core"
import { migrate, type SeedInput, seed } from "@wa/db"
import type { Cache } from "@wa/platform"
import { testPlatform } from "./platform"
import type { TestDb } from "./targets"

const example = JSON.parse(
  readFileSync(new URL("../../packages/db/seeds/example.json", import.meta.url), "utf8"),
) as SeedInput

export async function contentSetup(db: TestDb, cache?: Cache) {
  await migrate(db.database)
  await seed(db.database, example)
  const { platform } = testPlatform(db)
  if (cache) platform.cache = cache
  const hooks = new HookEngine({ warn() {}, error() {} })
  if (cache) registerCachePurge(hooks, cache)
  configureContent(() => platform)
  const admin: ServiceContext = {
    platform,
    hooks,
    providers: providerRegistryFor(platform).bind(platform).providers,
    user: {
      id: "admin",
      role: "administrator",
      capabilities: new Set(ROLE_CAPABILITIES.administrator),
    },
  }
  return { platform, hooks, admin }
}
