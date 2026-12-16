import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import {
  areaParamSchema,
  getWidgetArea,
  listWidgetAreas,
  replaceWidgetArea,
  replaceWidgetAreas,
  WIDGET_CAPABILITY,
  widgetAreaPutSchema,
  widgetAreasPutSchema,
} from "../services/widgets.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const guard = requireCapability(WIDGET_CAPABILITY)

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
}
