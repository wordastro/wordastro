import { request as apiRequest, expect, test } from "@playwright/test"

// Comment moderation end to end: a visitor comments on a published post through the public
// API, then the admin approves it, replies inline, edits it, marks it spam and deletes it.
// The first admin may already exist (another spec ran first); signing up is then a no-op.
const EMAIL = "first@example.com"
const PASSWORD = "correct-horse-battery"

test("moderates a visitor comment from Pending to deleted", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))
  const stamp = Date.now()
  const text = `Wombats are great ${stamp}`
  const edited = `Wombats are very great ${stamp}`

  await request.post("/wa-api/auth/sign-up/email", {
    headers: { "X-WA-Request": "1", Origin: origin },
    data: { email: EMAIL, password: PASSWORD, name: "First User" },
  })
  await page.goto("/wa-admin/login")
  await page.getByLabel("Email Address").fill(EMAIL)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Log In" }).click()
  await expect(page).toHaveURL(/\/wa-admin$/)

  // A published post, created with the admin's session.
  const headers = { "X-WA-Request": "1", Origin: origin }
  const created = await page.request.post("/wa-api/entries", {
    headers,
    data: { collection: "posts", title: `Comment target ${stamp}` },
  })
  expect(created.status()).toBe(201)
  const { id } = (await created.json()).data as { id: string }
  const published = await page.request.post(`/wa-api/entries/${id}/publish`, { headers, data: {} })
  expect(published.status(), await published.text()).toBe(200)

  // A signed-out visitor comments through the public endpoint.
  const visitor = await apiRequest.newContext({ baseURL: origin })
  const submitted = await visitor.post(`/wa-api/entries/${id}/comments`, {
    data: { authorName: "Visitor Vee", authorEmail: "vee@example.com", content: text },
  })
  expect(submitted.status()).toBe(201)
  expect((await submitted.json()).data.status).toBe("pending")
  await visitor.dispose()

  // Pending tab → Approve.
  await page.goto("/wa-admin/comments")
  await expect(page.getByRole("heading", { name: "Comments", level: 1 })).toBeVisible()
  await page.getByRole("link", { name: /^Pending/ }).click()
  await expect(page).toHaveURL(/comment_status=pending/)
  const row = () => page.getByRole("row").filter({ hasText: text })
  await expect(row()).toBeVisible()
  await row().hover()
  await row().getByRole("button", { name: "Approve", exact: true }).click()
  await expect(page.getByText("1 comment approved.")).toBeVisible()

  // All tab → Reply inline.
  await page.goto("/wa-admin/comments")
  await row().hover()
  await row().getByRole("button", { name: "Reply" }).click()
  await row().getByLabel("Reply to Visitor Vee").fill(`Thanks ${stamp}`)
  await row().getByRole("button", { name: "Submit Reply" }).click()
  await expect(page.getByText("Reply posted.")).toBeVisible()
  await expect(page.getByRole("row").filter({ hasText: `Thanks ${stamp}` })).toContainText(
    "In reply to Visitor Vee",
  )

  // Edit screen → new content.
  await row().getByRole("link", { name: "Edit", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Edit Comment" })).toBeVisible()
  await page.getByLabel("Comment", { exact: true }).fill(edited)
  await page.getByRole("button", { name: "Update" }).click()
  await expect(page.getByText("Comment updated.")).toBeVisible()
  await expect(page.getByLabel("Comment", { exact: true })).toHaveValue(edited)

  // Mark as spam, then delete permanently from the Spam tab.
  await page.goto("/wa-admin/comments")
  const editedRow = page.getByRole("row").filter({ hasText: edited })
  await editedRow.hover()
  await editedRow.getByRole("button", { name: "Spam", exact: true }).click()
  await expect(page.getByText("1 comment marked as spam.")).toBeVisible()
  await page.getByRole("link", { name: /^Spam/ }).click()
  await editedRow.hover()
  await editedRow.getByRole("button", { name: "Delete Permanently" }).click()
  await expect(page.getByText("1 comment permanently deleted.")).toBeVisible()
  await expect(page.getByRole("row").filter({ hasText: edited })).toHaveCount(0)

  expect(errors).toEqual([])
})
