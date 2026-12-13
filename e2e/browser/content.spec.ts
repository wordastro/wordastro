import { type APIRequestContext, expect, test } from "@playwright/test"

// Public pages come from the seeded database through the catch-all route.
// Admin calls use the separate `request` fixture, so the browser page stays an
// anonymous visitor and its responses go through the page cache.
const EMAIL = "first@example.com"
const PASSWORD = "correct-horse-battery"

function csrfHeaders(origin: string) {
  return { "X-WA-Request": "1", Origin: origin }
}

/** Signs up the first admin, or signs in when an earlier spec already did. */
async function signInAdmin(request: APIRequestContext, origin: string) {
  const headers = csrfHeaders(origin)
  const signUp = await request.post("/wa-api/auth/sign-up/email", {
    headers,
    data: { email: EMAIL, password: PASSWORD, name: "First User" },
  })
  if (signUp.ok()) return
  const signIn = await request.post("/wa-api/auth/sign-in/email", {
    headers,
    data: { email: EMAIL, password: PASSWORD },
  })
  expect(signIn.status()).toBe(200)
}

interface EntryBody {
  data: { id: string; slug: string }
}

test("shows a service update on the next load and previews drafts", async ({
  page,
  request,
}, testInfo) => {
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const heading = page.getByRole("heading", { level: 1 })

  // The seeded post renders, and the second load is served from the page cache.
  const first = await page.goto("/hello-world/")
  expect(first?.status()).toBe(200)
  await expect(heading).toHaveText("Hello world")
  const cached = await page.reload()
  expect(cached?.headers()["x-wa-cache"]).toBe("hit")

  await signInAdmin(request, origin)
  const list = await request.get("/wa-api/entries?collection=posts")
  const items = ((await list.json()) as { data: { items: { id: string; slug: string }[] } }).data
    .items
  const post = items.find((item) => item.slug === "hello-world")
  if (!post) throw new Error("the seeded post is missing")
  const updated = await request.patch(`/wa-api/entries/${post.id}`, {
    headers: csrfHeaders(origin),
    data: { title: "Hello again" },
  })
  expect(updated.status()).toBe(200)

  // The update purged the cached page: the very next load shows the new title.
  const fresh = await page.reload()
  expect(fresh?.headers()["x-wa-cache"]).toBe("miss")
  await expect(heading).toHaveText("Hello again")
  await page.goto("/")
  await expect(page.getByRole("link", { name: "Hello again" })).toBeVisible()

  // A draft is a public 404 and opens with its preview link.
  const created = await request.post("/wa-api/entries", {
    headers: csrfHeaders(origin),
    data: { collection: "posts", title: "Secret draft", slug: "secret-draft" },
  })
  expect(created.status()).toBe(201)
  const draft = ((await created.json()) as EntryBody).data
  const hidden = await page.goto("/secret-draft/")
  expect(hidden?.status()).toBe(404)
  await expect(heading).toHaveText("Page not found")

  const link = await request.post(`/wa-api/content/posts/${draft.id}/preview-url`, {
    headers: csrfHeaders(origin),
    data: { expiresIn: "10m" },
  })
  expect(link.status()).toBe(200)
  const { url } = ((await link.json()) as { data: { url: string } }).data
  const preview = await page.goto(url)
  expect(preview?.status()).toBe(200)
  await expect(heading).toHaveText("Secret draft")
  await expect(page.getByRole("status")).toHaveText("Preview")
})
