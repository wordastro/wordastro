import { createApp, createLazyApp } from "@wa/core"
import { migrate } from "@wa/db"
import type { Platform } from "@wa/platform"
import type { APIRoute } from "astro"
import config from "../../../wa.config"

export const prerender = false

async function cloudflareEnv(): Promise<unknown> {
  const mod = (await import(/* @vite-ignore */ "cloudflare:workers")) as { env?: unknown }
  return mod.env
}

async function buildApp(): Promise<ReturnType<typeof createApp>> {
  const factory = config.platform
  let env: unknown
  if (factory.kind === "cloudflare") {
    env = await cloudflareEnv()
  } else {
    const { mkdir } = await import("node:fs/promises")
    await mkdir("./data/uploads", { recursive: true })
  }
  const created =
    factory.kind === "cloudflare"
      ? (factory.create(env) as Promise<Platform>)
      : (factory.create() as Promise<Platform>)
  const platform = await created
  await migrate(platform.db)
  return createApp(platform, factory.kind, { siteUrl: config.siteUrl })
}

const getApp = createLazyApp(buildApp)

export const ALL: APIRoute = async (ctx) => (await getApp()).fetch(ctx.request)
