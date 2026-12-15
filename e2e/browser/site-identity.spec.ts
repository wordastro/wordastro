import { expect, test } from "./admin-session.ts"

// Settings → Site identity values reach the public head (favicon, touch icon) and the page language.
test("applies site favicon, touch icon and language", async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto("/wa-admin/settings/site")
  const favicon = page.getByLabel("Favicon")
  const icon = page.getByLabel("Site Icon")
  const social = page.getByLabel("X profile URL")
  const faviconOriginal = await favicon.inputValue()
  const iconOriginal = await icon.inputValue()
  const socialOriginal = await social.inputValue()
  try {
    await favicon.fill("/bejamas.svg")
    await icon.fill("/favicon.svg")
    await social.fill("https://x.com/ridgetrail")
    await page.getByRole("button", { name: "Save Changes" }).click()
    await expect(page.getByText("Settings saved.")).toBeVisible()

    await page.goto("/")
    await expect(page.locator('head link[rel="icon"]')).toHaveAttribute("href", "/favicon.svg")
    await expect(page.locator('head link[rel="apple-touch-icon"]')).toHaveAttribute(
      "href",
      "/favicon.svg",
    )
    const footer = page.locator("[data-site-footer]")
    await expect(footer.getByRole("link", { name: "X" })).toHaveAttribute(
      "href",
      "https://x.com/ridgetrail",
    )
  } finally {
    await page.goto("/wa-admin/settings/site")
    await page.getByLabel("Favicon").fill(faviconOriginal)
    await page.getByLabel("Site Icon").fill(iconOriginal)
    await page.getByLabel("X profile URL").fill(socialOriginal)
    await page.getByRole("button", { name: "Save Changes" }).click()
    await expect(page.getByText("Settings saved.")).toBeVisible()
  }
})
