import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import {
  changeUserRoles,
  deleteUsers,
  sendPasswordReset,
  userDeleteSchema,
  userRoleSchema,
} from "../services/user-admin.ts"
import {
  createUser,
  updateUser,
  userCreateSchema,
  userUpdateSchema,
} from "../services/user-write.ts"
import { getUser, listRoles, listUsers, userListSchema } from "../services/users.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const idParam = z.object({ id: z.string().min(1).max(64) })

/** Users RPC (docs/06 §9): `users:list`, `users:create`, `users:edit`, `users:promote`, `users:delete`. */
export function userRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .get(
      "/users",
      requireCapability("users:list"),
      zValidator("query", userListSchema, invalidInput),
      async (c) => ok(c, await listUsers(await serviceContext(c, hooks), c.req.valid("query"))),
    )
    .post(
      "/users",
      requireCapability("users:create"),
      zValidator("json", userCreateSchema, invalidInput),
      async (c) =>
        ok(c, await createUser(await serviceContext(c, hooks), c.req.valid("json")), 201),
    )
    .get("/users/roles", requireCapability("users:list"), async (c) =>
      ok(c, await listRoles(await serviceContext(c, hooks))),
    )
    .post(
      "/users/role",
      requireCapability("users:promote"),
      zValidator("json", userRoleSchema, invalidInput),
      async (c) =>
        ok(c, await changeUserRoles(await serviceContext(c, hooks), c.req.valid("json"))),
    )
    .post(
      "/users/delete",
      requireCapability("users:delete"),
      zValidator("json", userDeleteSchema, invalidInput),
      async (c) => ok(c, await deleteUsers(await serviceContext(c, hooks), c.req.valid("json"))),
    )
    .get(
      "/users/:id",
      requireCapability("users:edit"),
      zValidator("param", idParam, invalidInput),
      async (c) => ok(c, await getUser(await serviceContext(c, hooks), c.req.valid("param").id)),
    )
    .patch(
      "/users/:id",
      requireCapability("users:edit"),
      zValidator("param", idParam, invalidInput),
      zValidator("json", userUpdateSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await updateUser(ctx, c.req.valid("param").id, c.req.valid("json")))
      },
    )
    .post(
      "/users/:id/password-reset",
      requireCapability("users:edit"),
      zValidator("param", idParam, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        const origin = (c.get("waAuth").siteUrl ?? new URL(c.req.url).origin).replace(/\/$/, "")
        return ok(c, await sendPasswordReset(ctx, c.req.valid("param").id, { origin }))
      },
    )
}
