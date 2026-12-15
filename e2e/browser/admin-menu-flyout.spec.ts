import { expect, test } from "./admin-session.ts"

// Admin menu parents expand their submenu instead of navigating immediately; child links navigate.
test("opens the Appearance submenu before navigating to a child", async ({ page }) => {
  await page.goto("/wa-admin/posts")
  const menu = page.getByRole("navigation", { name: "Main menu" })
  const appearance = menu.getByRole("link", { name: "Appearance", exact: true })
  const submenu = page.locator('[data-menu-submenu="appearance"]')
  await expect(submenu).toBeHidden()

  await appearance.click()
  await expect(page).toHaveURL(/\/wa-admin\/posts$/)
  await expect(submenu).toBeVisible()
  await expect(appearance).toHaveAttribute("aria-expanded", "true")
  await expect(submenu.getByRole("link", { name: "Editor" })).toBeVisible()

  await submenu.getByRole("link", { name: "Styles" }).click()
  await expect(page).toHaveURL(/\/wa-admin\/appearance\/styles$/)
  await expect(appearance).toHaveAttribute("aria-expanded", "true")

  await appearance.click()
  await expect(page).toHaveURL(/\/wa-admin\/appearance\/styles$/)
  await expect(submenu).toBeHidden()
  await expect(appearance).toHaveAttribute("aria-expanded", "false")
})
