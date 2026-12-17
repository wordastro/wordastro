import { type Platform, PlatformFeatureError } from "@wa/platform"
import { Hono } from "hono"
import { type AuthEnv, type AuthRuntime, createAuthRuntime } from "./auth/runtime.ts"
import { ProviderError } from "./contracts/types.ts"
import { HookEngine } from "./hooks/engine.ts"
import { msg } from "./msg.ts"
import { fail, ok } from "./responses.ts"
import { aiRoutes } from "./routes/ai.ts"
import { apiTokenRoutes } from "./routes/api-tokens.ts"
import { authRoutes } from "./routes/auth.ts"
import { changesetRoutes } from "./routes/changesets.ts"
import { collectionRoutes } from "./routes/collections.ts"
import { commentRoutes } from "./routes/comments.ts"
import { componentRoutes } from "./routes/components.ts"
import { definitionRoutes } from "./routes/definitions.ts"
import { entryRoutes } from "./routes/entries.ts"
import { fieldGroupRoutes } from "./routes/field-groups.ts"
import { manifestRoutes } from "./routes/manifest.ts"
import { mcpRoutes } from "./routes/mcp.ts"
import { meRoutes } from "./routes/me.ts"
import { mediaRoutes } from "./routes/media.ts"
import { menuRoutes } from "./routes/menus.ts"
import { oauthRoutes } from "./routes/oauth.ts"
import { optionsRoutes } from "./routes/options.ts"
import { patternRoutes } from "./routes/patterns.ts"
import { previewRoutes } from "./routes/preview.ts"
import { privacyRoutes } from "./routes/privacy.ts"
import { profileRoutes } from "./routes/profile.ts"
import { providerRoutes } from "./routes/providers.ts"
import { redirectRoutes } from "./routes/redirects.ts"
import { searchRoutes } from "./routes/search.ts"
import { siteAuthRoutes } from "./routes/site-auth.ts"
import { siteDesignRevisionRoutes } from "./routes/site-design-revisions.ts"
import { toolRoutes } from "./routes/tools.ts"
import { userRoutes } from "./routes/users.ts"
import { widgetRoutes } from "./routes/widgets.ts"
import { ServiceError } from "./services/context.ts"

const PROVIDER_STATUS: Record<ProviderError["code"], number> = {
  PROVIDER_UNAVAILABLE: 503,
  PROVIDER_TIMEOUT: 504,
  PROVIDER_BAD_RESPONSE: 502,
  PROVIDER_CALL_LIMIT: 429,
  CONTRACT_VERSION_UNSUPPORTED: 400,
  CONTRACT_CONFORMANCE_FAILED: 422,
  DEFINITION_STEP_LIMIT: 422,
  PROVIDER_SIGNATURE_INVALID: 401,
  PROVIDER_HOLD_CONFLICT: 409,
  PROVIDER_QUOTA_EXCEEDED: 429,
  CHANGESET_NOT_PENDING: 409,
}

export type ProfileName = "node" | "cloudflare" | "bun" | "docker"

export interface HealthPayload {
  status: "ok"
  profile: ProfileName
  features: Platform["features"]
}

/** Known non-param routes, used to answer 405 instead of 404 for a wrong method. */
const routeTable: Record<string, ReadonlySet<string>> = {
  "/wa-api/health": new Set(["GET", "HEAD"]),
  "/wa-api/me": new Set(["GET", "HEAD"]),
  "/wa-api/api-tokens": new Set(["GET", "HEAD", "POST"]),
  "/wa-api/entries": new Set(["GET", "HEAD", "POST"]),
  "/wa-api/ai/chat": new Set(["POST"]),
  "/wa-api/ai/agent": new Set(["POST"]),
  "/wa-api/ai/builder/plan": new Set(["POST"]),
  "/wa-api/ai/builder/build": new Set(["POST"]),
  "/wa-api/collections": new Set(["GET", "HEAD", "POST"]),
  "/wa-api/search": new Set(["GET", "HEAD"]),
  "/wa-api/site-auth/register": new Set(["POST"]),
  "/wa-api/site-auth/login": new Set(["POST"]),
  "/wa-api/site-auth/logout": new Set(["POST"]),
  "/wa-api/manifest": new Set(["GET", "HEAD"]),
  "/wa-api/options": new Set(["GET", "HEAD", "PATCH"]),
  "/wa-api/providers": new Set(["GET", "HEAD"]),
  "/wa-api/definitions": new Set(["GET", "HEAD", "POST"]),
  "/wa-api/changesets": new Set(["GET", "HEAD", "POST"]),
  "/wa-api/providers/callback": new Set(["POST"]),
  "/wa-api/providers/remote": new Set(["POST"]),
  "/wa-api/providers/outbox": new Set(["GET", "HEAD"]),
  "/wa-api/media": new Set(["GET", "HEAD", "POST"]),
  "/wa-api/media/generate": new Set(["POST"]),
  "/wa-api/media/from-url": new Set(["POST"]),
  "/wa-api/comments": new Set(["GET", "HEAD"]),
  "/wa-api/comments/bulk": new Set(["POST"]),
  "/wa-api/menus": new Set(["GET", "HEAD", "POST"]),
  "/wa-api/redirects": new Set(["GET", "HEAD", "POST"]),
  "/wa-api/redirects/import": new Set(["POST"]),
  "/wa-api/components": new Set(["GET", "HEAD", "POST"]),
  "/wa-api/patterns": new Set(["GET", "HEAD", "POST"]),
  "/wa-api/widget-areas": new Set(["GET", "HEAD", "PUT"]),
  "/wa-api/widget-areas/preview": new Set(["POST"]),
  "/wa-api/site-design/revisions": new Set(["GET", "HEAD"]),
  "/wa-api/site-design/autosave": new Set(["GET", "HEAD", "PUT", "DELETE"]),
  "/wa-api/plugins/custom-fields/field-groups": new Set(["GET", "HEAD", "POST"]),
  "/wa-api/plugins/custom-fields/field-groups/export": new Set(["GET", "HEAD"]),
  "/wa-api/plugins/custom-fields/field-groups/import": new Set(["POST"]),
  "/wa-api/plugins/custom-fields/field-groups/import-legacy": new Set(["POST"]),
  "/wa-api/mcp": new Set(["POST"]),
  "/wa-api/mcp/skill": new Set(["GET", "HEAD"]),
  "/wa-api/oauth/register": new Set(["POST"]),
  "/wa-api/oauth/token": new Set(["POST"]),
  "/wa-api/oauth/device/code": new Set(["POST"]),
  "/wa-api/menus/locations": new Set(["GET", "HEAD", "PUT"]),
  "/wa-api/users": new Set(["GET", "HEAD", "POST"]),
  "/wa-api/users/role": new Set(["POST"]),
  "/wa-api/users/delete": new Set(["POST"]),
  "/wa-api/me/profile": new Set(["GET", "HEAD", "PATCH"]),
  "/wa-api/me/password": new Set(["POST"]),
  "/wa-api/me/sessions/revoke-others": new Set(["POST"]),
  "/wa-api/site-health": new Set(["GET", "HEAD"]),
  "/wa-api/jobs": new Set(["GET", "HEAD"]),
  "/wa-api/privacy-requests": new Set(["GET", "HEAD", "POST"]),
  "/wa-api/privacy/confirm": new Set(["GET", "HEAD", "POST"]),
  "/wa-api/privacy/download": new Set(["GET", "HEAD"]),
}

export interface AppOptions {
  /** Public site URL (`siteUrl` in wa.config); the request origin is used when absent. */
  siteUrl?: string
  /** Hook pipeline shared by every service call; an empty engine when absent. */
  hooks?: HookEngine
  /** Shared auth runtime, so Astro pages and the API use one Better Auth instance. */
  auth?: AuthRuntime
}

function resolveProfile(profile: ProfileName | (() => ProfileName) | undefined): ProfileName {
  if (typeof profile === "function") return profile()
  if (profile) return profile
  return "node"
}

/** `GET /wa-api/health`: profile and platform features. */
function healthRoutes(platform: Platform, profile: ProfileName | (() => ProfileName) | undefined) {
  return new Hono<AuthEnv>().get("/health", (c) => {
    const payload: HealthPayload = {
      status: "ok",
      profile: resolveProfile(profile),
      features: platform.features,
    }
    return ok(c, payload)
  })
}

/** Routes registered by chaining, so their types reach the `hono/client` RPC client. */
function typedRoutes(
  platform: Platform,
  profile: ProfileName | (() => ProfileName) | undefined,
  hooks: HookEngine,
) {
  return new Hono<AuthEnv>()
    .route("/", healthRoutes(platform, profile))
    .route("/", authRoutes())
    .route("/", meRoutes())
    .route("/", apiTokenRoutes())
    .route("/", aiRoutes(hooks))
    .route("/", collectionRoutes(hooks))
    .route("/", entryRoutes(hooks))
    .route("/", previewRoutes(hooks))
    .route("/", searchRoutes(hooks))
    .route("/", siteAuthRoutes())
    .route("/", manifestRoutes(hooks))
    .route("/", optionsRoutes(hooks))
    .route("/", providerRoutes(hooks))
    .route("/", definitionRoutes(hooks))
    .route("/", changesetRoutes(hooks))
    .route("/", mediaRoutes(hooks))
    .route("/", commentRoutes(hooks))
    .route("/", componentRoutes(hooks))
    .route("/", fieldGroupRoutes(hooks))
    .route("/", mcpRoutes(hooks))
    .route("/", oauthRoutes())
    .route("/", patternRoutes(hooks))
    .route("/", siteDesignRevisionRoutes(hooks))
    .route("/", menuRoutes(hooks))
    .route("/", widgetRoutes(hooks))
    .route("/", redirectRoutes(hooks))
    .route("/", userRoutes(hooks))
    .route("/", profileRoutes(hooks))
    .route("/", privacyRoutes(hooks))
    .route(
      "/",
      toolRoutes(hooks, () => resolveProfile(profile)),
    )
}

/** RPC client type (`hc<AppType>("/wa-api")`); paths are relative to `/wa-api`. */
export type AppType = ReturnType<typeof typedRoutes>

/**
 * Builds the Hono application served at `/wa-api`.
 * The platform is resolved by the caller so the same app runs on every profile.
 */
export function createApp(
  platform: Platform,
  profile?: ProfileName | (() => ProfileName),
  options: AppOptions = {},
): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>({ strict: false }).basePath("/wa-api")
  const runtime = options.auth ?? createAuthRuntime(platform, options.siteUrl)
  const hooks = options.hooks ?? new HookEngine()

  app.use(async (c, next) => {
    c.set("waAuth", runtime)
    await next()
  })

  app.route("/", typedRoutes(platform, profile, hooks))

  app.notFound((c) => {
    const allowed = routeTable[c.req.path]
    if (allowed && !allowed.has(c.req.method)) {
      return fail(c, 405, { code: "METHOD_NOT_ALLOWED", message: msg("Method not allowed") })
    }
    return fail(c, 404, { code: "NOT_FOUND", message: msg("Not found") })
  })

  app.onError((error, c) => {
    if (error instanceof ServiceError) {
      const { code, message, fields } = error
      return fail(c, error.status, { code, message, ...(fields ? { fields } : {}) })
    }
    if (error instanceof PlatformFeatureError) {
      return fail(c, 503, { code: "FEATURE_DISABLED", message: error.message })
    }
    if (error instanceof ProviderError) {
      const status = PROVIDER_STATUS[error.code] ?? 500
      return fail(c, status, { code: error.code, message: error.message })
    }
    const message = error instanceof Error ? error.message : String(error)
    console.error(`wa-api error: ${message}`)
    return fail(c, 500, { code: "INTERNAL_ERROR", message: msg("Internal server error") })
  })

  return app
}
