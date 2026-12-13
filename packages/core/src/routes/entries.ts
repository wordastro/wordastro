import { zValidator } from "@hono/zod-validator"
import type { Hono } from "hono"
import { z } from "zod"
import { requireUser } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import { createEntry, getEntry, listEntries, updateEntry } from "../services/entries.ts"
import { entryCreateSchema, entryListSchema, entryUpdateSchema } from "../services/entry-input.ts"
import {
  deleteEntryPermanently,
  publishEntry,
  restoreEntry,
  trashEntry,
  unpublishEntry,
} from "../services/entry-status.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const idParam = z.object({ id: z.string().min(1).max(64) })
const deleteQuery = z.object({ permanent: z.enum(["0", "1"]).optional() })

/** Admin RPC `entries` (docs/13 §3); capabilities and hooks are enforced by the services. */
export function registerEntryRoutes(app: Hono<AuthEnv>, hooks: HookEngine): void {
  app.get(
    "/entries",
    requireUser(),
    zValidator("query", entryListSchema, invalidInput),
    async (c) => ok(c, await listEntries(await serviceContext(c, hooks), c.req.valid("query"))),
  )

  app.get("/entries/:id", requireUser(), zValidator("param", idParam, invalidInput), async (c) =>
    ok(c, await getEntry(await serviceContext(c, hooks), c.req.valid("param").id)),
  )

  app.post(
    "/entries",
    requireUser(),
    zValidator("json", entryCreateSchema, invalidInput),
    async (c) => ok(c, await createEntry(await serviceContext(c, hooks), c.req.valid("json")), 201),
  )

  app.patch(
    "/entries/:id",
    requireUser(),
    zValidator("param", idParam, invalidInput),
    zValidator("json", entryUpdateSchema, invalidInput),
    async (c) => {
      const ctx = await serviceContext(c, hooks)
      return ok(c, await updateEntry(ctx, c.req.valid("param").id, c.req.valid("json")))
    },
  )

  app.delete(
    "/entries/:id",
    requireUser(),
    zValidator("param", idParam, invalidInput),
    zValidator("query", deleteQuery, invalidInput),
    async (c) => {
      const ctx = await serviceContext(c, hooks)
      const { id } = c.req.valid("param")
      if (c.req.valid("query").permanent === "1") {
        await deleteEntryPermanently(ctx, id)
        return ok(c, { id, deleted: true })
      }
      return ok(c, await trashEntry(ctx, id))
    },
  )

  const transitions = { restore: restoreEntry, publish: publishEntry, unpublish: unpublishEntry }
  for (const [action, run] of Object.entries(transitions)) {
    app.post(
      `/entries/:id/${action}`,
      requireUser(),
      zValidator("param", idParam, invalidInput),
      async (c) => ok(c, await run(await serviceContext(c, hooks), c.req.valid("param").id)),
    )
  }
}
