import { expect, test } from "@playwright/test"

// The showcase page renders every Bejamas component from @wa/ui. It also proves
// client hydration works: a real click opens and closes a dialog.
test("renders the showcase and toggles a dialog without console errors", async ({ page }) => {
  const consoleErrors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text())
  })
  page.on("pageerror", (error) => consoleErrors.push(error.message))

  await page.goto("/wa-admin/ui")
  await expect(page.getByRole("heading", { name: "WA UI components", level: 1 })).toBeVisible()

  // A few representative sections must exist, each with its heading.
  for (const section of ["Button", "Table", "Overlays"]) {
    await expect(page.getByRole("heading", { name: section, level: 2, exact: true })).toBeVisible()
  }
  await expect(page.getByRole("table").first()).toBeVisible()

  const trigger = page.getByRole("button", { name: "Dialog", exact: true })
  await trigger.click()

  const dialog = page.locator('[data-slot="dialog-content"]:visible')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText("Dialog title", { exact: true })).toBeVisible()

  await dialog.getByRole("button", { name: "Close", exact: true }).first().click()
  await expect(page.locator('[data-slot="dialog-content"]:visible')).toHaveCount(0)

  expect(consoleErrors).toEqual([])
})
