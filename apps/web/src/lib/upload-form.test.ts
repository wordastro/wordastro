import { describe, expect, it } from "vitest"
import { readUploadForm } from "./upload-form"

/** A multipart body sent as a stream, so no Content-Length is known up front. */
function chunkedUpload(size: number): Request {
  const form = new FormData()
  form.append("file", new File(["x".repeat(size)], "a.txt"))
  const encoded = new Response(form)
  return new Request("http://localhost/wa-admin/media/new", {
    method: "POST",
    headers: { "content-type": encoded.headers.get("content-type") ?? "" },
    body: encoded.body,
    duplex: "half",
  } as RequestInit)
}

describe("readUploadForm", () => {
  it("parses a chunked body under the cap", async () => {
    const request = chunkedUpload(100)
    expect(request.headers.get("content-length")).toBeNull()
    const form = await readUploadForm(request, 1024)
    expect(form?.get("file")).toMatchObject({ size: 100 })
  })

  it("stops a chunked body that passes the cap while streaming", async () => {
    expect(await readUploadForm(chunkedUpload(4096), 1024)).toBeNull()
  })

  it("rejects a declared Content-Length over the cap without reading", async () => {
    const request = new Request("http://localhost/", {
      method: "POST",
      headers: { "content-length": "2048" },
      body: "x",
    })
    expect(await readUploadForm(request, 1024)).toBeNull()
  })
})
