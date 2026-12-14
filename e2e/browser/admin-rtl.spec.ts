import { expect, test } from "./admin-session.ts"

// Right-to-left layout end to end: with `dir="rtl"` forced on <html>, the admin menu sits on the
// right, the main content to its left, and no screen scrolls sideways. No RTL locale ships yet,
// so the attribute is set in the page; the layout only uses logical (start/end) utilities.
const SCREENS = [
  "/wa-admin",
  "/wa-admin/posts",
  "/wa-admin/posts/new",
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
})
