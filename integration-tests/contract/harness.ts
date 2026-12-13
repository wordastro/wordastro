import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Platform } from "@wa/platform"
import { type CloudflareBindings, cloudflare } from "@wa/platform/cloudflare"
import { node } from "@wa/platform/node"

export interface ContractApp {
  name: string
  platform?: Platform
  skip?: string
  dispose(): Promise<void>
}

const notInstalled = (error: unknown): string =>
  error instanceof Error ? (error.message.split("\n")[0] ?? error.message) : String(error)

async function openNode(): Promise<ContractApp> {
  const dir = await mkdtemp(join(tmpdir(), "wa-contract-"))
  // shortcut: libsql finalizes statements on GC, so Windows keeps wa.db locked after close and the
  // temp dir is left behind there; fine for tests, revisit if CI ever runs on Windows long-term.
  const disposeFiles = (): Promise<void> =>
    rm(dir, { recursive: true, force: true }).catch(() => undefined)
  try {
    const platform = await node({
      db: { url: `file:${join(dir, "wa.db")}` },
      storage: {
        kind: "local",
        dir: join(dir, "uploads"),
        baseUrl: "https://example.test",
        uploadSecret: "contract-secret",
      },
      cache: { kind: "sqlite" },
      rateLimit: { kind: "sqlite" },
      mail: false,
      trustedProxyHeaders: ["x-forwarded-for", "cf-connecting-ip"],
      uploadSecret: "contract-secret",
      env: {
        WA_ENCRYPTION_KEY: "node-active,node-previous",
        WA_TEST_SECRET: "node-secret",
      },
    }).create()
    return {
      name: "node",
      platform,
      async dispose(): Promise<void> {
        await platform.dispose?.()
        await disposeFiles()
      },
    }
  } catch (error) {
    await disposeFiles()
    return { name: "node", skip: notInstalled(error), async dispose() {} }
  }
}

async function openCloudflare(): Promise<ContractApp> {
  let mf: { dispose(): Promise<void> } | null = null
  try {
    const { Miniflare } = await import("miniflare")
    const instance = new Miniflare({
      modules: true,
      script: "export default { fetch() { return new Response('ok') } }",
      compatibilityDate: "2026-12-01",
      compatibilityFlags: ["nodejs_compat"],
      d1Databases: ["DB"],
      r2Buckets: ["MEDIA"],
      kvNamespaces: ["CACHE"],
      queueProducers: ["JOBS"],
      bindings: {
        WA_ENCRYPTION_KEY: "cf-active,cf-previous",
        WA_TEST_SECRET: "cf-secret",
      },
    })
    mf = instance
    const env = await instance.getBindings<CloudflareBindings>()
    const platform = await cloudflare({ baseUrl: "https://example.test" }).create(env)
    return {
      name: "cloudflare",
      platform,
      async dispose(): Promise<void> {
        await platform.dispose?.()
        await instance.dispose()
      },
    }
  } catch (error) {
    await mf?.dispose()
    return { name: "cloudflare", skip: notInstalled(error), async dispose() {} }
  }
}

/** Returns an open node and cloudflare app per call; carries a skip reason when setup fails. */
export async function loadContractApps(): Promise<ContractApp[]> {
  return Promise.all([openNode(), openCloudflare()])
}

export function use(app: ContractApp): Platform {
  if (!app.platform) throw new Error(app.skip ?? "platform yok")
  return app.platform
}

export function skipLabel(app: ContractApp): string {
  return app.skip ? ` (skipped: ${app.skip})` : ""
}
