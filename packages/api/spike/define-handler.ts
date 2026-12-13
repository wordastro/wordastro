import { createRoute, OpenAPIHono } from "@hono/zod-openapi"
import { hc } from "hono/client"
import { defineHandler } from "hono/handler"
import { z } from "zod"

/** Request and response schemas for the spike route. */
const echoRequest = z.object({ message: z.string().min(1) })
const echoResponse = z.object({ message: z.string(), length: z.number().int() })

const echoHandler = defineHandler({
  json: echoRequest,
  response: echoResponse,
})((c, input) => ({
  message: input.json.message,
  length: input.json.message.length,
}))

export const app = new OpenAPIHono()

app.post("/spike/echo", echoHandler)

/** `hc` infers the response type from the chained route. */
export const client = hc<typeof app>("http://localhost")

export type EchoResult = Awaited<ReturnType<ReturnType<typeof client.spike.echo.$post>["json"]>>
const typeCheck: EchoResult = { message: "hi", length: 2 }

app.openapi(
  createRoute({
    method: "post",
    path: "/spike/echo",
    request: { body: { content: { "application/json": { schema: echoRequest } } } },
    responses: {
      200: { content: { "application/json": { schema: echoResponse } }, description: "Echo" },
    },
  }),
  echoHandler,
)

export const document = app.getOpenAPIDocument({
  openapi: "3.1.0",
  info: { title: "WordAstro handler spike", version: "0.0.0" },
})

export { typeCheck }
