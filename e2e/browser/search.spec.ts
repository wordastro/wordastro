import { type APIRequestContext, expect, test } from "@playwright/test"

// Search is a public page; the entry is prepared through the admin API so the
// visitor's page stays anonymous and exercises the published-only filter.
const EMAIL = "first@example.com"
const PASSWORD = "correct-horse-battery"
const TITLE = "Unique search entry"
const SLUG = "unique-search-entry"
const WORD = "quokka"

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

test("finds a published entry, highlights the match and opens its page", async ({
  page,
  request,
}, testInfo) => {
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  await signInAdmin(request, origin)

  const created = await request.post("/wa-api/entries", {
    headers: csrfHeaders(origin),
    data: {
      collection: "posts",
      title: TITLE,
      slug: SLUG,
      excerpt: `A ${WORD} appears in this snippet.`,
    },
  })
  expect(created.status()).toBe(201)
  const { id } = ((await created.json()) as { data: { id: string } }).data
  const published = await request.post(`/wa-api/entries/${id}/publish`, {
    headers: csrfHeaders(origin),
    data: {},
  })
  expect(published.status()).toBe(200)

  await page.goto(`/search?s=${WORD}`)
  const link = page.getByRole("link", { name: TITLE })
  await expect(link).toBeVisible()
  await expect(page.locator("mark").first()).toHaveText(new RegExp(WORD, "i"))

  await link.click()
  await expect(page).toHaveURL(new RegExp(`/${SLUG}/$`))
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE)
})

test("shows a no-results message for a missing word", async ({ page }) => {
  await page.goto("/search?s=zzzznothing")
  await expect(page.getByText("No results")).toBeVisible()
})
