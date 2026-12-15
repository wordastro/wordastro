import { expect, test } from "./admin-session.ts"

// Appearance → Posts inside the Design shell: post list with filters and preview, Add New Post and
// legacy /wa-admin/posts/edit URLs redirected into the shell.
test("lists posts in the Design shell and opens the new post editor", async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1600, height: 920 })
  await page.goto("/wa-admin/appearance/posts")
  await expect(page.locator("[data-design-shell]")).toBeVisible()
  const sidebar = page.locator("[data-posts-sidebar]")
  await expect(sidebar).toBeVisible()
  await expect(sidebar.getByRole("heading", { name: "Posts" })).toBeVisible()
  await expect(sidebar.getByRole("link", { name: "All Posts" })).toHaveAttribute(
    "aria-current",
    "page",
  )
  await expect(page.locator("[data-posts-panel]")).toBeVisible()
  await expect(page.locator("iframe[data-posts-preview]")).toBeVisible()
  await page.getByRole("link", { name: "Add New Post" }).first().click()
  await expect(page).toHaveURL(/\/wa-admin\/appearance\/posts\/new$/)
  await expect(page.locator("[data-posts-sidebar]")).toBeVisible()
  await expect(page.locator("[data-post-editor-panel]")).toBeVisible()
  await expect(page.locator("[data-carta-editor]")).toBeVisible()
  await expect(page.locator("[data-markdown-editor]")).toBeVisible()
  await page.goto("/wa-admin/appearance/editor")
  await expect(
    page.locator("[data-design-sidebar]").getByRole("link", { name: "Posts", exact: true }),
  ).toHaveAttribute("href", "/wa-admin/appearance/posts")
})
