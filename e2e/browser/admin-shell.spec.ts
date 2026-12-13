import { expect, test } from "@playwright/test"

// The admin shell end to end: login guard, menu, collapse, list table and settings.
// Whichever spec runs first creates the first admin; the others sign in instead.
const EMAIL = "first@example.com"
const PASSWORD = "correct-horse-battery"
const DRAFT = "Quokka field notes"
const SITE_NAME = "Quokka Press"

test("guards the admin, lists and trashes posts, and saves general settings", async ({
  page,
  request,
}, testInfo) => {
  // A long journey; headed slow-motion runs need the extra time.
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))

  // Without a session the dashboard redirects to the login screen.
  await page.goto("/wa-admin")
  await expect(page).toHaveURL(/\/wa-admin\/login\?redirect_to=%2Fwa-admin$/)

  // The first admin may not exist yet; the separate request context keeps the page anonymous.
  await request.post("/wa-api/auth/sign-up/email", {
    headers: { "X-WA-Request": "1", Origin: origin },
    data: { email: EMAIL, password: PASSWORD, name: "First User" },
  })
  await page.getByLabel("Email Address").fill(EMAIL)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Log In" }).click()
  await expect(page).toHaveURL(/\/wa-admin$/)
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible()

  const menu = page.getByRole("navigation", { name: "Main menu" })
  await expect(menu.getByRole("link", { name: "Posts", exact: true })).toBeVisible()
  await expect(menu.getByRole("link", { name: "Settings", exact: true })).toBeVisible()

  // The collapsed menu survives a reload (nanostores persisted to localStorage).
  const shell = page.locator("[data-wa-shell]")
  await page.getByRole("button", { name: "Collapse Menu" }).click()
  await expect(shell).toHaveAttribute("data-collapsed", "true")
  await page.reload()
  await expect(shell).toHaveAttribute("data-collapsed", "true")
  await page.getByRole("button", { name: "Collapse Menu" }).click()
  await expect(shell).toHaveAttribute("data-collapsed", "false")

  // Quick Draft creates a draft post.
  await page.getByLabel("Title").fill(DRAFT)
  await page.getByLabel("Content").fill("Notes from the field.")
  await page.getByRole("button", { name: "Save Draft" }).click()
  await expect(page.getByText("Draft saved.")).toBeVisible()

  // The posts list shows the seeded post and the draft; the Drafts tab filters by status.
  await page.goto("/wa-admin/posts")
  const table = page.getByRole("table")
  await expect(table.getByRole("link", { name: "Hello world" })).toBeVisible()
  await expect(table.getByRole("link", { name: DRAFT })).toBeVisible()
  await page
    .getByRole("navigation", { name: "Filter by status" })
    .getByRole("link", { name: /^Drafts/ })
    .click()
  await expect(page).toHaveURL(/post_status=draft/)
  await expect(table.getByRole("link", { name: DRAFT })).toBeVisible()
  await expect(table.getByRole("link", { name: "Hello world" })).toHaveCount(0)

  // Search goes through the URL too.
  await page.goto("/wa-admin/posts")
  await page.getByRole("searchbox", { name: "Search Posts" }).fill("quokka")
  await page.getByRole("button", { name: "Search Posts" }).click()
  await expect(page).toHaveURL(/[?&]s=quokka/)
  await expect(table.getByRole("link", { name: DRAFT })).toBeVisible()
  await expect(table.getByRole("link", { name: "Hello world" })).toHaveCount(0)

  // Bulk "Move to Trash" moves the draft into the Trash tab.
  await page.getByRole("checkbox", { name: `Select ${DRAFT}` }).check()
  await page.getByLabel("Select bulk action").selectOption("trash")
  await page.getByRole("button", { name: "Apply" }).click()
  await expect(page.getByText("1 item moved to the Trash.")).toBeVisible()
  await page.goto("/wa-admin/posts?post_status=trash")
  await expect(table.getByRole("checkbox", { name: `Select ${DRAFT}` })).toHaveCount(1)

  // Settings → General saves the site title; the admin bar and site <title> use it.
  await page.goto("/wa-admin/settings/general")
  const originalTitle = await page.getByLabel("Site Title").inputValue()
  await page.getByLabel("Site Title").fill(SITE_NAME)
  await page.getByRole("button", { name: "Save Changes" }).click()
  await expect(page.getByText("Settings saved.")).toBeVisible()
  await page.goto("/wa-admin/settings/general")
  await expect(page.getByLabel("Site Title")).toHaveValue(SITE_NAME)
  await page.goto("/")
  await expect(page).toHaveTitle(SITE_NAME)

  // Restore the title so later specs see the default site name.
  await page.goto("/wa-admin/settings/general")
  await page.getByLabel("Site Title").fill(originalTitle)
  await page.getByRole("button", { name: "Save Changes" }).click()
  await expect(page.getByText("Settings saved.")).toBeVisible()

  expect(errors).toEqual([])
})
