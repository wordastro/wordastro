import { expect, test } from "./admin-session.ts"

// Appearance → Themes and Fonts: active theme card, Add Theme dialog and the Fonts shortcut into
// the Styles Typography section.
test("shows the active theme, Add Theme dialog and Fonts shortcut", async ({ page }) => {
  await page.goto("/wa-admin/appearance/themes")
  await expect(page.getByRole("heading", { name: "Themes", level: 1 })).toBeVisible()
  const card = page.locator('[data-theme-card="twentyfive"]')
  await expect(card).toContainText("Twenty Five")
  await expect(card).toContainText("Active")
  await expect(card.getByRole("link", { name: "Open Site Editor" })).toHaveAttribute(
    "href",
    "/wa-admin/appearance/editor",
  )
  await card.getByRole("link", { name: "Fonts", exact: true }).click()
  await expect(page).toHaveURL(/\/wa-admin\/appearance\/styles\?section=typography$/)
  await expect(page.getByRole("heading", { name: "Typography" })).toBeVisible()

  await page.goto("/wa-admin/appearance/themes")
  await page.getByRole("button", { name: "Add Theme" }).first().click()
  const dialog = page.getByRole("dialog", { name: "Add Theme" })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText("themes/")
  await dialog.getByRole("button", { name: "Close" }).last().click()
  await expect(dialog).toBeHidden()
})
