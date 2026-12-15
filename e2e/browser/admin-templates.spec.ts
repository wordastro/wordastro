import { expect, test } from "./admin-session.ts"

// Appearance → Templates (site editor reference SE08): Design sidebar, template cards and the
// Add Template dialog.
test("lists templates in the Design shell and opens the Add Template dialog", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 920 })
  await page.goto("/wa-admin/appearance/templates")
  await expect(page.locator("[data-templates-sidebar]")).toBeVisible()
  await expect(page.getByRole("heading", { name: "Templates", level: 2 })).toBeVisible()
  await expect(page.locator("[data-template-card]")).toHaveCount(8)
  const blogHome = page.locator('[data-template-card="home"]')
  await expect(blogHome).toContainText("Blog Home")
  await expect(blogHome).toContainText("Displays the latest posts")

  await page.getByRole("searchbox", { name: "Search templates" }).fill("404")
  await page.getByRole("searchbox", { name: "Search templates" }).press("Enter")
  await expect(page.locator("[data-template-card]")).toHaveCount(1)
  await expect(page.locator('[data-template-card="404"]')).toContainText("Page: 404")

  await page.goto("/wa-admin/appearance/templates")
  await page.getByRole("button", { name: "Add Template" }).click()
  const dialog = page.getByRole("dialog", { name: "Add Template" })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Front Page" })).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Single item: Post" })).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Custom template" })).toBeVisible()

  await dialog.getByRole("button", { name: "Pages", exact: true }).click()
  await expect(dialog.getByRole("heading", { name: "Add template: Page" })).toBeVisible()
  await expect(dialog).toContainText("specific item chosen")
  await dialog.getByRole("button", { name: "Back" }).click()

  await dialog.getByRole("button", { name: "Custom template" }).click()
  await expect(dialog.getByRole("heading", { name: "Create custom template" })).toBeVisible()
  await expect(dialog).toContainText("manually applied to any post or page")
  const name = `Promo Layout ${Date.now()}`
  await dialog.locator('[name="name"]').fill(name)
  await dialog.getByRole("button", { name: "Create", exact: true }).click()
  await expect(page.getByRole("status")).toContainText("Custom template created.")
  const card = page.locator("[data-template-card]").filter({ hasText: name })
  await expect(card).toContainText("Custom")
  await card.getByRole("button", { name: `Delete ${name} template` }).click()
  await expect(page).not.toHaveURL(/created=/)
  await expect(page.locator("[data-template-card]").filter({ hasText: name })).toHaveCount(0)
  await expect(page.locator("[data-template-card]")).toHaveCount(8)
})
