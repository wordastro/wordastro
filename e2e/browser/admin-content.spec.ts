import { expect, test } from "@playwright/test"

// Content screens end to end: a category in the taxonomy screen, then a post written,
// published, read on the site, renamed and trashed from the edit screen.
// The first admin may already exist (another spec ran first); signing up is then a no-op.
const EMAIL = "first@example.com"
const PASSWORD = "correct-horse-battery"
const CATEGORY = "Field Reports"
const TITLE = "Wombat dispatch"
const RENAMED = "Wombat dispatch revised"
const BODY = "Wombats dig long burrows at night."

test("creates a category, publishes, edits and trashes a post", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))

  await request.post("/wa-api/auth/sign-up/email", {
    headers: { "X-WA-Request": "1", Origin: origin },
    data: { email: EMAIL, password: PASSWORD, name: "First User" },
  })
  await page.goto("/wa-admin/login")
  await page.getByLabel("Email Address").fill(EMAIL)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Log In" }).click()
  await expect(page).toHaveURL(/\/wa-admin$/)

  // Core collections exist without any seed: Pages lists, even when empty.
  await page.goto("/wa-admin/pages")
  await expect(page.getByRole("heading", { name: "Pages", level: 1 })).toBeVisible()
  await expect(page.getByRole("link", { name: "Add New Page" }).first()).toBeVisible()

  // Posts → Categories: add a category through the add form.
  await page.goto("/wa-admin/posts")
  await page
    .getByRole("navigation", { name: "Main menu" })
    .getByRole("link", { name: "Categories" })
    .click()
  await expect(page).toHaveURL(/\/wa-admin\/taxonomy\/category$/)
  await page.getByLabel("Name", { exact: true }).fill(CATEGORY)
  await page.getByRole("button", { name: "Add New Category" }).click()
  await expect(page.getByText("Category added.")).toBeVisible()
  const terms = page.getByRole("table")
  await expect(terms.getByRole("link", { name: CATEGORY })).toBeVisible()
  await expect(terms.getByRole("link", { name: "Uncategorized" })).toBeVisible()

  // Add New Post with body, excerpt, category and tags, then Publish.
  await page.goto("/wa-admin/posts/new")
  await page.getByLabel("Title", { exact: true }).fill(TITLE)
  await page.getByLabel("Content", { exact: true }).fill(BODY)
  await page.getByLabel("Excerpt", { exact: true }).fill("Burrow notes.")
  await page.getByRole("checkbox", { name: CATEGORY }).check()
  await page.getByLabel("Tags", { exact: true }).fill("wombat, burrow")
  await page.getByRole("button", { name: "Publish" }).click()
  await expect(page.getByText("Post published.")).toBeVisible()
  await expect(page).toHaveURL(/\/wa-admin\/posts\/[0-9A-Z]+\?message=published$/)
  const editUrl = page.url().split("?")[0] ?? ""
  await expect(page.getByRole("checkbox", { name: CATEGORY })).toBeChecked()
  await expect(page.getByLabel("Tags", { exact: true })).toHaveValue(/wombat/)

  // The list shows it as published.
  await page.goto("/wa-admin/posts")
  const row = page
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name: TITLE, exact: true }) })
  await expect(row.getByRole("cell", { name: "Published", exact: true })).toBeVisible()

  // The public permalink renders the title and body.
  await page.goto(editUrl)
  const permalink = await page.getByTestId("permalink").getAttribute("href")
  if (!permalink) throw new Error("the permalink is missing")
  await page.goto(permalink)
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE)
  await expect(page.getByText(BODY)).toBeVisible()

  // Rename and Update; the list follows.
  await page.goto(editUrl)
  await page.getByLabel("Title", { exact: true }).fill(RENAMED)
  await page.getByRole("button", { name: "Update" }).click()
  await expect(page.getByText("Post updated.")).toBeVisible()
  await page.goto("/wa-admin/posts")
  await expect(
    page.getByRole("table").getByRole("link", { name: RENAMED, exact: true }),
  ).toBeVisible()

  // Move to Trash from the edit screen.
  await page.goto(editUrl)
  await page.getByRole("button", { name: "Move to Trash" }).click()
  await expect(page).toHaveURL(/\/wa-admin\/posts\?trashed=1$/)
  await expect(page.getByText("1 item moved to the Trash.")).toBeVisible()
  await expect(
    page.getByRole("table").getByRole("link", { name: RENAMED, exact: true }),
  ).toHaveCount(0)

  expect(errors).toEqual([])
})
