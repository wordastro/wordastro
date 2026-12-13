import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import {
  addMenuItem,
  deleteMenuItem,
  menuItemCreateSchema,
  menuItemUpdateSchema,
  updateMenuItem,
} from "../services/menu-items.ts"
import {
  getMenuLocations,
  menuLocationsQuerySchema,
  menuLocationsSchema,
  setMenuLocations,
} from "../services/menu-locations.ts"
import {
  createMenu,
  deleteMenu,
  getMenu,
  listMenus,
  MENU_CAPABILITY,
  menuCreateSchema,
  menuStructureSchema,
  menuUpdateSchema,
  saveMenuStructure,
  updateMenu,
} from "../services/menus.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const idParam = z.object({ id: z.string().min(1).max(64) })
const itemParam = idParam.extend({ itemId: z.string().min(1).max(64) })
const guard = requireCapability(MENU_CAPABILITY)

/** Appearance → Menus RPC (docs/06 §6.4): menus, items, structure and locations. */
export function menuRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .get("/menus", guard, async (c) => ok(c, await listMenus(await serviceContext(c, hooks))))
    .post("/menus", guard, zValidator("json", menuCreateSchema, invalidInput), async (c) =>
      ok(c, await createMenu(await serviceContext(c, hooks), c.req.valid("json")), 201),
    )
    .get(
      "/menus/locations",
      guard,
      zValidator("query", menuLocationsQuerySchema, invalidInput),
      async (c) =>
        ok(c, await getMenuLocations(await serviceContext(c, hooks), c.req.valid("query"))),
    )
    .put(
      "/menus/locations",
      guard,
      zValidator("json", menuLocationsSchema, invalidInput),
      async (c) =>
        ok(c, await setMenuLocations(await serviceContext(c, hooks), c.req.valid("json"))),
    )
    .get("/menus/:id", guard, zValidator("param", idParam, invalidInput), async (c) =>
      ok(c, await getMenu(await serviceContext(c, hooks), c.req.valid("param").id)),
    )
    .patch(
      "/menus/:id",
      guard,
      zValidator("param", idParam, invalidInput),
      zValidator("json", menuUpdateSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await updateMenu(ctx, c.req.valid("param").id, c.req.valid("json")))
      },
    )
    .delete("/menus/:id", guard, zValidator("param", idParam, invalidInput), async (c) => {
      await deleteMenu(await serviceContext(c, hooks), c.req.valid("param").id)
      return ok(c, { deleted: true })
    })
    .put(
      "/menus/:id/structure",
      guard,
      zValidator("param", idParam, invalidInput),
      zValidator("json", menuStructureSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await saveMenuStructure(ctx, c.req.valid("param").id, c.req.valid("json")))
      },
    )
    .post(
      "/menus/:id/items",
      guard,
      zValidator("param", idParam, invalidInput),
      zValidator("json", menuItemCreateSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await addMenuItem(ctx, c.req.valid("param").id, c.req.valid("json")), 201)
      },
    )
    .patch(
      "/menus/:id/items/:itemId",
      guard,
      zValidator("param", itemParam, invalidInput),
      zValidator("json", menuItemUpdateSchema, invalidInput),
      async (c) => {
        const { id, itemId } = c.req.valid("param")
        const ctx = await serviceContext(c, hooks)
        return ok(c, await updateMenuItem(ctx, id, itemId, c.req.valid("json")))
      },
    )
    .delete(
      "/menus/:id/items/:itemId",
      guard,
      zValidator("param", itemParam, invalidInput),
      async (c) => {
        const { id, itemId } = c.req.valid("param")
        await deleteMenuItem(await serviceContext(c, hooks), id, itemId)
        return ok(c, { deleted: true })
      },
    )
}
