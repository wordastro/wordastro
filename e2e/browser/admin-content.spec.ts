import { expect, test } from "./admin-session.ts"

// Content screens end to end: a category in the taxonomy screen, then a post written,
// published, read on the site, renamed and trashed from the edit screen.
// The admin session comes from admin.setup.ts.
const CATEGORY = "Field Reports"
const TITLE = "Wombat dispatch"
const RENAMED = "Wombat dispatch revised"
const BODY = "Wombats dig long burrows at night."

test("creates a category, publishes, edits and trashes a post", async ({ page }) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))

  await page.goto("/wa-admin")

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
  await page.getByRole("textbox", { name: "Add title" }).fill(TITLE)
  // New posts open the block editor: the empty canvas starts a paragraph.
  await page.getByRole("button", { name: "Type / to choose a block" }).click()
  await page.keyboard.type(BODY)
  // Selecting a block shows the Block tab; the post's own fields live in the Post tab.
  await page.getByRole("tab", { name: "Post" }).click()
  // The excerpt edits in a pop-up; the term panels start collapsed.
  await page.getByRole("button", { name: "Add an excerpt…" }).click()
  await page.getByRole("textbox", { name: "Excerpt" }).fill("Burrow notes.")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("button", { name: "Burrow notes." })).toBeVisible()
  await page.locator("summary", { hasText: "Categories" }).click()
  await page.getByRole("checkbox", { name: CATEGORY }).check()
  await page.locator("summary", { hasText: "Tags" }).click()
  await page.getByLabel("Tags", { exact: true }).fill("wombat, burrow")
  const bar = page.getByRole("toolbar", { name: "Editor toolbar" })
  await bar.getByRole("button", { name: "Publish" }).click()
  await expect(page.getByText("Post published.")).toBeVisible()
  await expect(page).toHaveURL(/\/wa-admin\/posts\/[0-9A-Z]+\?message=published$/)
  const editUrl = page.url().split("?")[0] ?? ""
  await expect(page.getByRole("checkbox", { name: CATEGORY, includeHidden: true })).toBeChecked()
  await expect(page.getByRole("textbox", { name: "Tags", includeHidden: true })).toHaveValue(
    /wombat/,
  )
  await expect(page.getByRole("button", { name: "Burrow notes." })).toBeAttached()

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
  await page.getByRole("textbox", { name: "Add title" }).fill(RENAMED)
  await bar.getByRole("button", { name: "Update" }).click()
  await expect(page.getByText("Post updated.")).toBeVisible()
  await page.goto("/wa-admin/posts")
  await expect(
    page.getByRole("table").getByRole("link", { name: RENAMED, exact: true }),
  ).toBeVisible()

  // Move to Trash from the edit screen.
  await page.goto(editUrl)
  await page.getByRole("tab", { name: "Post" }).click()
  await page.getByRole("button", { name: "Actions" }).click()
  await page.getByRole("menuitem", { name: "Move to Trash" }).click()
  await expect(page).toHaveURL(/\/wa-admin\/posts\?trashed=1$/)
  await expect(page.getByText("1 item moved to the Trash.")).toBeVisible()
  await expect(
    page.getByRole("table").getByRole("link", { name: RENAMED, exact: true }),
  ).toHaveCount(0)

  expect(errors).toEqual([])
})
