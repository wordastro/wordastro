import { request as playwrightRequest } from "@playwright/test"
import { expect, test } from "./admin-session.ts"

// Entry history (docs/07 §4.8): the Post tab lists revisions and restores an older snapshot;
// edits also autosave as a separate revision after a short debounce.
test("restores an earlier revision and autosaves edits", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const created = await request.post("/wa-api/entries", {
    headers,
    data: {
      collection: "posts",
      title: "Revision one",
      slug: `revision-ui-${Date.now()}`,
      contentFormat: "markdown",
      content: "# One",
    },
  })
  expect(created.status(), await created.text()).toBe(201)
  const entry = (await created.json()).data as { id: string; version: number }
  const first = await request.patch(`/wa-api/entries/${entry.id}`, {
    headers,
    data: { title: "Revision two", content: "# Two", version: entry.version },
  })
  expect(first.status()).toBe(200)
  const second = await request.patch(`/wa-api/entries/${entry.id}`, {
    headers,
    data: {
      title: "Revision three",
      content: "# Three",
      version: (await first.json()).data.version,
    },
  })
  expect(second.status()).toBe(200)

  await page.goto(`/wa-admin/posts/${entry.id}?editor=markdown`)
  await expect(page.getByLabel("Add title")).toHaveValue("Revision three")
  await page.locator("details[data-revisions] summary").click()
  const older = page.locator("details[data-revisions] li", { hasText: "Revision two" })
  await expect(older).toBeVisible()
  await older.getByRole("button", { name: "View" }).click()
  const preview = page.locator("[data-revision-preview]")
  await expect(preview).toBeVisible()
  await expect(preview.locator("[data-preview-title]")).toHaveText("Revision two")
  await expect(preview.locator("[data-preview-content]")).toContainText("# Two")
  await preview.getByRole("button", { name: "Close" }).click()
  await expect(preview).toBeHidden()
  await older.getByRole("button", { name: "Compare" }).click()
  const diff = page.locator("[data-revision-diff]")
  await expect(diff).toBeVisible()
  await expect(diff.locator("[data-diff-meta]")).toHaveText("+1 / -1")
  await expect(diff.locator("[data-diff-lines]")).toContainText("- # Two")
  await expect(diff.locator("[data-diff-lines]")).toContainText("+ # Three")
  await diff.getByRole("button", { name: "Close" }).click()
  await expect(diff).toBeHidden()
  await older.getByRole("button", { name: "Restore" }).click()
  await page.waitForURL(/message=restored/)
  await expect(page.getByLabel("Add title")).toHaveValue("Revision two")
  await expect(page.getByText("Post restored.")).toBeVisible()

  await page.getByLabel("Add title").fill("Autosaved title")
  await page.locator('textarea[aria-label="Content"]').fill("# Autosaved body")
  await expect(page.getByText("Draft autosaved.")).toBeVisible({ timeout: 10_000 })
  const listed = await request.get(`/wa-api/entries/${entry.id}/revisions`, { headers })
  const revisions = (await listed.json()).data as { kind: string; title: string | null }[]
  expect(
    revisions.some(
      (revision) => revision.kind === "autosave" && revision.title === "Autosaved title",
    ),
  ).toBe(true)
  await request.delete(`/wa-api/entries/${entry.id}`, {
    headers: { ...headers, "Content-Type": "application/json" },
  })
})

test("shows another editor's lock banner and takes over", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const stamp = Date.now()
  const created = await request.post("/wa-api/entries", {
    headers,
    data: {
      collection: "posts",
      title: "Locked entry",
      slug: `locked-ui-${stamp}`,
      contentFormat: "markdown",
      content: "# Locked",
    },
  })
  expect(created.status(), await created.text()).toBe(201)
  const entry = (await created.json()).data as { id: string }

  const email = `editor-${stamp}@example.com`
  const password = "Correct-Horse-42!"
  const user = await request.post("/wa-api/users", {
    headers,
    data: {
      username: `editor${stamp}`,
      email,
      password,
      role: "editor",
      firstName: "Other",
      lastName: "Editor",
    },
  })
  expect(user.status(), await user.text()).toBe(201)

  const other = await playwrightRequest.newContext({ baseURL: origin })
  const signedIn = await other.post("/wa-api/auth/sign-in/email", {
    headers,
    data: { email, password },
  })
  expect(signedIn.status(), await signedIn.text()).toBe(200)
  const locked = await other.post(`/wa-api/entries/${entry.id}/lock`, { headers, data: {} })
  expect(locked.status(), await locked.text()).toBe(200)

  await page.goto(`/wa-admin/posts/${entry.id}?editor=markdown`)
  const banner = page.locator("[data-lock-banner]")
  await expect(banner).toBeVisible()
  await expect(banner).toContainText("is editing this entry.")
  await banner.getByRole("button", { name: "Take over" }).click()
  await expect(banner).toBeHidden()

  await request.delete(`/wa-api/entries/${entry.id}`, {
    headers: { ...headers, "Content-Type": "application/json" },
  })
  await other.dispose()
})
