# defineHandler spike

- `defineHandler({ json, response })` exists in Hono 5 (`hono/handler`) and validates both the request body and the returned value. A schema mismatch returns 400/500 instead of the handler result.
- `hc<typeof app>` infers the `POST /spike/echo` response as `{ message: string; length: number }`; the compile-time assertion in `define-handler.ts` pins it.
- OpenAPI: `defineHandler` routes are not registered in the OpenAPI registry automatically. The same handler can be attached with `app.openapi(createRoute(...), handler)`, which is what the spike does to produce `document`.
- Limitation: response validation runs in every environment, so the helper must stay behind one wrapper file if the experimental API changes.
- Runtime check: `bun -e 'import("./spike/define-handler.ts").then(async (m) => console.log((await m.document).paths))'` from `packages/api`.
