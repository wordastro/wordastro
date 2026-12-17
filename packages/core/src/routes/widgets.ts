import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import {
  areaParamSchema,
  createWidgetAreasPreview,
  getPublicWidgetAreaPayload,
  getWidgetArea,
  listWidgetAreas,
  replaceWidgetArea,
  replaceWidgetAreas,
  WIDGET_CAPABILITY,
  widgetAreaPutSchema,
  widgetAreasPreviewSchema,
  widgetAreasPutSchema,
} from "../services/widgets.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const guard = requireCapability(WIDGET_CAPABILITY)

const publicQuerySchema = z.object({
  locale: z.string().max(35).optional(),
  context: z.string().max(200).optional(),
})

/** Appearance → Widgets RPC (docs/18 §6.3); capability is checked in the services. */
export function widgetRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .get("/widget-areas", guard, async (c) =>
      ok(c, await listWidgetAreas(await serviceContext(c, hooks))),
    )
    .get(
      "/widget-areas/:name",
      guard,
      zValidator("param", areaParamSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await getWidgetArea(ctx, c.req.valid("param").name))
      },
    )
    .put(
      "/widget-areas",
      guard,
      zValidator("json", widgetAreasPutSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await replaceWidgetAreas(ctx, c.req.valid("json")))
      },
    )
    .put(
      "/widget-areas/:name",
      guard,
      zValidator("param", areaParamSchema, invalidInput),
      zValidator("json", widgetAreaPutSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(
          c,
          await replaceWidgetArea(
            ctx,
            c.req.valid("param").name,
            c.req.valid("json"),
            c.req.header("if-match"),
          ),
        )
      },
    )
    .post(
      "/widget-areas/preview",
      guard,
      zValidator("json", widgetAreasPreviewSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await createWidgetAreasPreview(ctx, c.req.valid("json")))
      },
    )
    .get(
      "/v1/public/widget-areas/:name",
      zValidator("param", areaParamSchema, invalidInput),
      zValidator("query", publicQuerySchema, invalidInput),
      async (c) => {
        const platform = c.get("waAuth").platform
        return ok(c, await getPublicWidgetAreaPayload(platform.db, c.req.valid("param").name))
      },
    )
}
