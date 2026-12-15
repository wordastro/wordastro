import { zValidator } from "@hono/zod-validator"
import { Hono, type MiddlewareHandler } from "hono"
import { bodyLimit } from "hono/body-limit"
import { z } from "zod"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { msg } from "../msg.ts"
import { fail, ok } from "../responses.ts"
import {
  editImage,
  generateImage,
  imageEditSchema,
  imageGenerateSchema,
} from "../services/ai-image.ts"
import {
  deleteMedia,
  getMedia,
  listMedia,
  maxUploadSize,
  mediaListSchema,
  mediaUpdateSchema,
  updateMedia,
  uploadMedia,
} from "../services/media.ts"
import { mediaFromUrlSchema, uploadMediaFromUrl } from "../services/media-url.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const idParam = z.object({ id: z.string().min(1).max(64) })
const uploadForm = z.object({
  file: z.instanceof(File, { message: msg("Choose a file to upload.") }),
})

/** Stops reading the body past the upload limit (plus room for multipart framing). */
const uploadLimit: MiddlewareHandler<AuthEnv> = async (c, next) => {
  const maxSize = (await maxUploadSize(c.get("waAuth").platform)) + 64 * 1024
  const limit = bodyLimit({
    maxSize,
    onError: (c) =>
      fail(c, 413, {
        code: "PAYLOAD_TOO_LARGE",
        message: msg("The file exceeds the maximum upload size."),
      }),
  })
  return limit(c, next)
}

/** Admin RPC `media` (docs/06 §4); capabilities are enforced by the services. */
export function mediaRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .get(
      "/media",
      requireCapability("media:upload"),
      zValidator("query", mediaListSchema, invalidInput),
      async (c) => ok(c, await listMedia(await serviceContext(c, hooks), c.req.valid("query"))),
    )
    .post(
      "/media",
      requireCapability("media:upload"),
      uploadLimit,
      zValidator("form", uploadForm, invalidInput),
      async (c) =>
        ok(c, await uploadMedia(await serviceContext(c, hooks), c.req.valid("form").file), 201),
    )
    .post(
      "/media/from-url",
      requireCapability("media:upload"),
      zValidator("json", mediaFromUrlSchema, invalidInput),
      async (c) =>
        ok(c, await uploadMediaFromUrl(await serviceContext(c, hooks), c.req.valid("json")), 201),
    )
    .post(
      "/media/generate",
      requireCapability("media:upload"),
      zValidator("json", imageGenerateSchema, invalidInput),
      async (c) =>
        ok(c, await generateImage(await serviceContext(c, hooks), c.req.valid("json")), 201),
    )
    .post(
      "/media/:id/edit",
      requireCapability("media:upload"),
      zValidator("param", idParam, invalidInput),
      zValidator("json", imageEditSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await editImage(ctx, c.req.valid("param").id, c.req.valid("json")), 201)
      },
    )
    .get(
      "/media/:id",
      requireCapability("media:upload"),
      zValidator("param", idParam, invalidInput),
      async (c) => ok(c, await getMedia(await serviceContext(c, hooks), c.req.valid("param").id)),
    )
    .patch(
      "/media/:id",
      requireCapability("media:upload"),
      zValidator("param", idParam, invalidInput),
      zValidator("json", mediaUpdateSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await updateMedia(ctx, c.req.valid("param").id, c.req.valid("json")))
      },
    )
    .delete(
      "/media/:id",
      requireCapability("media:upload"),
      zValidator("param", idParam, invalidInput),
      async (c) => {
        const { id } = c.req.valid("param")
        await deleteMedia(await serviceContext(c, hooks), id)
        return ok(c, { id, deleted: true })
      },
    )
}
