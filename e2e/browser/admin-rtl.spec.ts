import { expect, test } from "./admin-session.ts"

// Right-to-left layout end to end: with `dir="rtl"` forced on <html>, the admin menu sits on the
// right, the main content to its left, and no screen scrolls sideways. No RTL locale ships yet,
// so the attribute is set in the page; the layout only uses logical (start/end) utilities.
const SCREENS = [
  "/wa-admin",
  "/wa-admin/posts",
  "/wa-admin/media",
  "/wa-admin/nav-menus",
  "/wa-admin/users",
  "/wa-admin/tools/site-health",
  "/wa-admin/settings/general",
]

test("mirrors the admin layout right to left", async ({ page }) => {
  test.setTimeout(90_000)

  await page.goto("/wa-admin")

  for (const path of SCREENS) {
    await page.goto(path)
    await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"))
    const menu = await page.getByRole("navigation", { name: "Main menu" }).boundingBox()
    const main = await page.locator("main").boundingBox()
    if (!menu || !main) throw new Error(`${path}: menu or main content is not visible`)
    expect(main.x + main.width, `${path}: content ends before the menu`).toBeLessThanOrEqual(
      menu.x + 1,
    )
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow, `${path}: no horizontal overflow`).toBeLessThanOrEqual(0)
  }

  // The full-screen block editor has no menu: its settings sidebar moves to the left of the canvas.
  await page.goto("/wa-admin/posts/new")
  await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"))
  const canvas = await page.getByRole("region", { name: "Content" }).boundingBox()
  const sidebar = await page.getByRole("tablist", { name: "Settings" }).boundingBox()
  if (!canvas || !sidebar) throw new Error("the editor canvas or sidebar is not visible")
  expect(sidebar.x + sidebar.width).toBeLessThanOrEqual(canvas.x + 1)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow, "editor: no horizontal overflow").toBeLessThanOrEqual(0)
})

// Every @wa/ui overlay must open inside the viewport in right-to-left mode, without console errors.
test("opens the UI showcase overlays right to left", async ({ page }) => {
  const consoleErrors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text())
  })
  page.on("pageerror", (error) => consoleErrors.push(error.message))

  await page.goto("/wa-admin/ui")
  await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"))
  const viewport = page.viewportSize()
  if (!viewport) throw new Error("the page has no viewport")
  const inside = async (selector: string) => {
    const popup = page.locator(`${selector}:visible`)
    await expect(popup).toBeVisible()
    const box = await popup.boundingBox()
    if (!box) throw new Error(`${selector} has no box`)
    expect(box.x, `${selector}: starts inside the viewport`).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width, `${selector}: ends inside the viewport`).toBeLessThanOrEqual(
      viewport.width,
    )
  }

  await page.getByRole("button", { name: "Dialog", exact: true }).click()
  await inside('[data-slot="dialog-content"]')
  await page.keyboard.press("Escape")
  await expect(page.locator('[data-slot="dialog-content"]:visible')).toHaveCount(0)

  const dropdown = page.getByRole("button", { name: "Dropdown", exact: true })
  await dropdown.scrollIntoViewIfNeeded()
  await dropdown.click()
  await inside('[data-slot="dropdown-menu-content"]')
  await page.keyboard.press("Escape")

  expect(consoleErrors).toEqual([])
})
