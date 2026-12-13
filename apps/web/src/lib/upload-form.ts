// Admin upload body reader with a streaming size cap (docs/06 §4.2).

/** Largest admin upload request; checked before the body is parsed into memory. */
const MAX_UPLOAD_REQUEST = 100 * 1024 * 1024

/**
 * Parses the posted form, or returns null once the body passes `limit` bytes. The cap is counted
 * while streaming, so chunked bodies without (or lying about) Content-Length are stopped too.
 */
export async function readUploadForm(
  request: Request,
  limit = MAX_UPLOAD_REQUEST,
): Promise<FormData | null> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) return null
  if (!request.body) return request.formData()
  let total = 0
  const counted = request.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        total += chunk.byteLength
        if (total > limit) controller.error(new RangeError("Upload too large"))
        else controller.enqueue(chunk)
      },
    }),
  )
  const init = { method: request.method, headers: request.headers, body: counted, duplex: "half" }
  try {
    return await new Request(request.url, init as RequestInit).formData()
  } catch (error) {
    if (total > limit) return null
    throw error
  }
}
