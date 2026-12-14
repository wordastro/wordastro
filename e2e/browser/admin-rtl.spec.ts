import { expect, test } from "@playwright/test"

// Right-to-left layout end to end: with `dir="rtl"` forced on <html>, the admin menu sits on the
// right, the main content to its left, and no screen scrolls sideways. No RTL locale ships yet,
// so the attribute is set in the page; the layout only uses logical (start/end) utilities.
const EMAIL = "first@example.com"
const PASSWORD = "correct-horse-battery"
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

test("mirrors the admin layout right to left", async ({ page, request }, testInfo) => {
  test.setTimeout(90_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")

  await request.post("/wa-api/auth/sign-up/email", {
    headers: { "X-WA-Request": "1", Origin: origin },
    data: { email: EMAIL, password: PASSWORD, name: "First User" },
  })
  await page.goto("/wa-admin/login")
  await page.getByLabel("Email Address").fill(EMAIL)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Log In" }).click()
  await expect(page).toHaveURL(/\/wa-admin$/)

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
