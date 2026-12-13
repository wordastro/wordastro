import { expect, test } from "@playwright/test"

// Appearance → Menus end to end: create a menu, add a page and a custom link, nest the link
// with the Move buttons, rename it, assign the Primary location, check Manage Locations and
// delete the menu. The first admin may already exist (another spec ran first).
const EMAIL = "first@example.com"
const PASSWORD = "correct-horse-battery"

test("builds, nests, assigns and deletes a navigation menu", async ({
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
  page.on("dialog", (dialog) => dialog.accept())
  const stamp = Date.now()
  const menuName = `Main ${stamp}`
  const pageTitle = `Menu page ${stamp}`

  await request.post("/wa-api/auth/sign-up/email", {
    headers: { "X-WA-Request": "1", Origin: origin },
    data: { email: EMAIL, password: PASSWORD, name: "First User" },
  })
  await page.goto("/wa-admin/login")
  await page.getByLabel("Email Address").fill(EMAIL)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Log In" }).click()
  await expect(page).toHaveURL(/\/wa-admin$/)

  const headers = { "X-WA-Request": "1", Origin: origin }
  const created = await page.request.post("/wa-api/entries", {
    headers,
    data: { collection: "pages", title: pageTitle },
  })
  expect(created.status()).toBe(201)
  const { id } = (await created.json()).data as { id: string }
  const published = await page.request.post(`/wa-api/entries/${id}/publish`, { headers, data: {} })
  expect(published.status(), await published.text()).toBe(200)

  // Create the menu.
  await page.goto("/wa-admin/nav-menus?menu=new")
  await expect(page.getByRole("heading", { name: "Menus", level: 1 })).toBeVisible()
  await page.getByLabel("Menu Name").fill(menuName)
  await page.getByRole("button", { name: "Create Menu" }).click()
  await expect(page.getByText("Menu created.")).toBeVisible()

  // Pages panel (open first) → the page; Custom Links → a link.
  const pages = page.getByTestId("panel-entry-pages")
  await pages.getByLabel(pageTitle).check()
  await pages.getByRole("button", { name: "Add to Menu" }).click()
  await expect(page.getByText("Menu items added.")).toBeVisible()
  await page.getByRole("button", { name: "Custom Links" }).click()
  const custom = page.getByTestId("panel-custom")
  await custom.getByLabel("URL").fill("https://example.com/docs")
  await custom.getByLabel("Link Text").fill("Docs")
  await custom.getByRole("button", { name: "Add to Menu" }).click()
  await expect(page.getByText("Menu items added.")).toBeVisible()

  // Nest the link under the page with Move, then rename it and assign Primary.
  const link = () => page.locator("[data-menu-item]").filter({ hasText: "Custom Link" })
  await link().locator("summary").click()
  await link()
    .getByRole("button", { name: `Under ${pageTitle}` })
    .click()
  await expect(page.getByText("Menu saved.")).toBeVisible()
  await expect(link()).toHaveAttribute("data-depth", "1")
  await link().locator("summary").click()
  await link().getByLabel("Navigation Label").fill("Documentation")
  await page.getByLabel("Primary Menu").check()
  await page.getByRole("button", { name: "Save Menu" }).first().click()
  await expect(page.getByText("Menu saved.")).toBeVisible()

  // Reload: the structure and the location stay.
  await page.reload()
  await expect(link()).toContainText("Documentation")
  await expect(link()).toHaveAttribute("data-depth", "1")
  await expect(page.locator("[data-menu-item]").first()).toContainText(pageTitle)
  await expect(page.getByLabel("Primary Menu")).toBeChecked()

  // Manage Locations shows the assignment.
  await page.getByRole("link", { name: "Manage Locations" }).click()
  const primary = page.getByLabel("Primary Menu")
  await expect(primary.locator("option:checked")).toHaveText(menuName)
  await page.getByRole("button", { name: "Save Changes" }).click()
  await expect(page.getByText("Menu locations updated.")).toBeVisible()

  // Delete the menu.
  await page.getByRole("link", { name: "Edit Menus" }).click()
  await page.getByLabel("Select a menu to edit:").selectOption({ label: menuName })
  await page.getByRole("button", { name: "Select", exact: true }).click()
  await page.getByRole("button", { name: "Delete Menu" }).click()
  await expect(page.getByText("The menu has been deleted.")).toBeVisible()
  await expect(page.getByRole("option", { name: menuName })).toHaveCount(0)

  expect(errors).toEqual([])
})
