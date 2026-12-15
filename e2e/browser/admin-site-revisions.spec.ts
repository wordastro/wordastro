import { expect, test } from "./admin-session.ts"

// Site editor revision history (docs/20 §7): saves create home design snapshots and the Options
// menu's Revision history dialog restores an older snapshot.
test("restores an older home design revision from the history dialog", async ({ page }) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.goto("/wa-admin/appearance/editor")
  const canvas = page.frameLocator("iframe[title='Editor canvas']")
  const save = page.getByRole("button", { name: "Save", exact: true })
  await canvas.locator("[data-wa-type='core/heading'] h1").first().waitFor({ timeout: 15_000 })

  await canvas.locator("[data-wa-type='core/heading'] h1").first().click()
  const text = canvas.getByRole("textbox", { name: "Text" })
  await expect(text).toBeFocused()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type("Revision Alpha")
  await save.click()
  await expect(page.getByText("Design saved.")).toBeVisible()

  await canvas.locator("[data-wa-type='core/heading'] h1").first().click()
  const second = canvas.getByRole("textbox", { name: "Text" })
  await expect(second).toBeFocused()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type("Revision Beta")
  await save.click()
  await expect(page.getByText("Design saved.")).toBeVisible()

  await page
    .getByRole("toolbar", { name: "Editor toolbar" })
    .getByRole("button", { name: "Options" })
    .click()
  await page.getByRole("menuitem", { name: "Revision history" }).click()
  const dialog = page.getByRole("dialog", { name: "Revision history" })
  await expect(dialog).toBeVisible()
  const row = dialog.locator("[data-site-revisions] li", { hasText: "Revision Alpha" }).first()
  await expect(row).toBeVisible()
  await row.getByRole("button", { name: "Restore this revision" }).click()
  await page.waitForURL(/done=restored/)
  await expect(page.getByText("Revision restored.")).toBeVisible()
  const restored = page.frameLocator("iframe[title='Editor canvas']")
  await expect(restored.getByRole("heading", { level: 1, name: "Revision Alpha" })).toBeVisible({
    timeout: 15_000,
  })
  expect(errors).toEqual([])
})
