import { expect, test } from "./admin-session.ts"

// Settings → Providers: each contract card lists its providers and fail mode, and the menu
// reaches the screen from the admin shell.
test("shows provider contracts from the Settings menu", async ({ page }) => {
  await page.goto("/wa-admin")

  const menu = page.getByRole("navigation", { name: "Main menu" })
  await menu.getByRole("link", { name: "Settings", exact: true }).click()
  await menu.getByRole("link", { name: "Providers", exact: true }).click()
  await expect(page).toHaveURL(/\/wa-admin\/settings\/providers$/)
  await expect(page.getByRole("heading", { level: 1, name: "Providers" })).toBeVisible()

  const card = page.locator('[data-provider-card="email@1"]')
  await expect(card).toBeVisible()
  await expect(card).toContainText("core-mailer")
  await expect(card.getByText("If this provider fails, the action stops.")).toBeVisible()
})
