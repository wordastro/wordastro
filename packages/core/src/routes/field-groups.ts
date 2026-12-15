import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireUser } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import {
  createFieldGroup,
  deleteFieldGroup,
  duplicateFieldGroup,
  exportFieldGroups,
  fieldGroupCreateSchema,
  fieldGroupImportSchema,
  fieldGroupListSchema,
  fieldGroupUpdateSchema,
  getFieldGroup,
  importFieldGroups,
  listFieldGroups,
  updateFieldGroup,
} from "../services/field-groups.ts"
import { parseLegacyFieldGroups } from "../services/legacy-fields-import.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const keyParam = z.object({ key: z.string().min(1).max(64) })

/** Custom Fields field group RPC (docs/11 §12); capabilities are checked in the services. */
export function fieldGroupRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .get(
      "/plugins/custom-fields/field-groups",
      requireUser(),
      zValidator("query", fieldGroupListSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await listFieldGroups(ctx, c.req.valid("query")))
      },
    )
    .get("/plugins/custom-fields/field-groups/export", requireUser(), async (c) => {
      const ctx = await serviceContext(c, hooks)
      return ok(c, await exportFieldGroups(ctx))
    })
    .post(
      "/plugins/custom-fields/field-groups/import-legacy",
      requireUser(),
      zValidator("json", z.unknown(), invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        const parsed = parseLegacyFieldGroups(c.req.valid("json"))
        const result = await importFieldGroups(ctx, { groups: parsed.groups })
        return ok(c, { ...result, unknownTypes: parsed.unknownTypes }, 201)
      },
    )
    .post(
      "/plugins/custom-fields/field-groups/import",
      requireUser(),
      zValidator("json", fieldGroupImportSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await importFieldGroups(ctx, c.req.valid("json")))
      },
    )
    .get(
      "/plugins/custom-fields/field-groups/:key",
      requireUser(),
      zValidator("param", keyParam, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await getFieldGroup(ctx, c.req.valid("param").key))
      },
    )
    .post(
      "/plugins/custom-fields/field-groups",
      requireUser(),
      zValidator("json", fieldGroupCreateSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await createFieldGroup(ctx, c.req.valid("json")), 201)
      },
    )
    .post(
      "/plugins/custom-fields/field-groups/:key/duplicate",
      requireUser(),
      zValidator("param", keyParam, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await duplicateFieldGroup(ctx, c.req.valid("param").key), 201)
      },
    )
    .patch(
      "/plugins/custom-fields/field-groups/:key",
      requireUser(),
      zValidator("param", keyParam, invalidInput),
      zValidator("json", fieldGroupUpdateSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await updateFieldGroup(ctx, c.req.valid("param").key, c.req.valid("json")))
      },
    )
    .delete(
      "/plugins/custom-fields/field-groups/:key",
      requireUser(),
      zValidator("param", keyParam, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await deleteFieldGroup(ctx, c.req.valid("param").key))
      },
    )
}
