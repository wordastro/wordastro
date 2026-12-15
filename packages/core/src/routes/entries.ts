import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireUser } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import { createEntry, getEntry, listEntries, updateEntry } from "../services/entries.ts"
import { entryCreateSchema, entryListSchema, entryUpdateSchema } from "../services/entry-input.ts"
import { exportEntryMarkdown } from "../services/entry-markdown.ts"
import {
  deleteEntryPermanently,
  publishEntry,
  restoreEntry,
  trashEntry,
  unpublishEntry,
} from "../services/entry-status.ts"
import { acquireEditLock, releaseEditLock } from "../services/locks.ts"
import {
  autosaveEntry,
  autosaveSchema,
  getRevision,
  getRevisionDiff,
  listRevisions,
  restoreRevision,
  revisionRestoreSchema,
} from "../services/revisions.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const idParam = z.object({ id: z.string().min(1).max(64) })
const deleteQuery = z.object({ permanent: z.enum(["0", "1"]).optional() })
const revisionParam = z.object({
  id: z.string().min(1).max(64),
  revisionId: z.string().min(1).max(64),
})
const lockSchema = z.object({
  locale: z.string().min(2).max(35).optional(),
  steal: z.boolean().optional(),
})
const lockQuery = z.object({ locale: z.string().min(2).max(35).optional() })

/** Admin RPC `entries` (docs/13 §3); capabilities and hooks are enforced by the services. */
export function entryRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .get("/entries", requireUser(), zValidator("query", entryListSchema, invalidInput), async (c) =>
      ok(c, await listEntries(await serviceContext(c, hooks), c.req.valid("query"))),
    )
    .get("/entries/:id", requireUser(), zValidator("param", idParam, invalidInput), async (c) =>
      ok(c, await getEntry(await serviceContext(c, hooks), c.req.valid("param").id)),
    )
    .post(
      "/entries",
      requireUser(),
      zValidator("json", entryCreateSchema, invalidInput),
      async (c) =>
        ok(c, await createEntry(await serviceContext(c, hooks), c.req.valid("json")), 201),
    )
    .patch(
      "/entries/:id",
      requireUser(),
      zValidator("param", idParam, invalidInput),
      zValidator("json", entryUpdateSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await updateEntry(ctx, c.req.valid("param").id, c.req.valid("json")))
      },
    )
    .delete(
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
    .post(
      "/entries/:id/restore",
      requireUser(),
      zValidator("param", idParam, invalidInput),
      async (c) =>
        ok(c, await restoreEntry(await serviceContext(c, hooks), c.req.valid("param").id)),
    )
    .post(
      "/entries/:id/publish",
      requireUser(),
      zValidator("param", idParam, invalidInput),
      async (c) =>
        ok(c, await publishEntry(await serviceContext(c, hooks), c.req.valid("param").id)),
    )
    .post(
      "/entries/:id/unpublish",
      requireUser(),
      zValidator("param", idParam, invalidInput),
      async (c) =>
        ok(c, await unpublishEntry(await serviceContext(c, hooks), c.req.valid("param").id)),
    )
    .get(
      "/entries/:id/markdown",
      requireUser(),
      zValidator("param", idParam, invalidInput),
      async (c) => {
        const exported = await exportEntryMarkdown(
          await serviceContext(c, hooks),
          c.req.valid("param").id,
        )
        return new Response(exported.markdown, {
          status: 200,
          headers: {
            "content-type": "text/markdown; charset=utf-8",
            "content-disposition": `attachment; filename="${exported.filename}"`,
            "cache-control": "no-store",
          },
        })
      },
    )
    .get(
      "/entries/:id/revisions",
      requireUser(),
      zValidator("param", idParam, invalidInput),
      async (c) =>
        ok(c, await listRevisions(await serviceContext(c, hooks), c.req.valid("param").id)),
    )
    .get(
      "/entries/:id/revisions/:revisionId",
      requireUser(),
      zValidator("param", revisionParam, invalidInput),
      async (c) => {
        const { id, revisionId } = c.req.valid("param")
        return ok(c, await getRevision(await serviceContext(c, hooks), id, revisionId))
      },
    )
    .get(
      "/entries/:id/revisions/:revisionId/diff",
      requireUser(),
      zValidator("param", revisionParam, invalidInput),
      async (c) => {
        const { id, revisionId } = c.req.valid("param")
        return ok(c, await getRevisionDiff(await serviceContext(c, hooks), id, revisionId))
      },
    )
    .post(
      "/entries/:id/revisions/:revisionId/restore",
      requireUser(),
      zValidator("param", revisionParam, invalidInput),
      zValidator("json", revisionRestoreSchema, invalidInput),
      async (c) => {
        const { id, revisionId } = c.req.valid("param")
        return ok(
          c,
          await restoreRevision(
            await serviceContext(c, hooks),
            id,
            revisionId,
            c.req.valid("json"),
          ),
        )
      },
    )
    .put(
      "/entries/:id/autosave",
      requireUser(),
      zValidator("param", idParam, invalidInput),
      zValidator("json", autosaveSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await autosaveEntry(ctx, c.req.valid("param").id, c.req.valid("json")))
      },
    )
    .post(
      "/entries/:id/lock",
      requireUser(),
      zValidator("param", idParam, invalidInput),
      zValidator("json", lockSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await acquireEditLock(ctx, c.req.valid("param").id, c.req.valid("json")))
      },
    )
    .delete(
      "/entries/:id/lock",
      requireUser(),
      zValidator("param", idParam, invalidInput),
      zValidator("query", lockQuery, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await releaseEditLock(ctx, c.req.valid("param").id, c.req.valid("query")))
      },
    )
}
