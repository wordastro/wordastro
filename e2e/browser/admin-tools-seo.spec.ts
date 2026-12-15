import { expect, test } from "./admin-session.ts"

// Tools → SEO dashboard (docs/11 seo §2): score buckets, readability and links into redirects,
// the 404 monitor and the bulk editor.
test("shows the SEO dashboard and opens the focused tools", async ({ page }) => {
  await page.goto("/wa-admin/tools/seo")
  await expect(page.getByRole("heading", { name: "SEO", level: 1 })).toBeVisible()
  await expect(page.locator("[data-seo-scores] [data-seo-count]")).toHaveCount(4)
  await expect(page.locator("[data-seo-readability]")).toHaveText(/^\d+$/)
  await expect(page.locator("[data-seo-redirects]")).toHaveText(/^\d+$/)
  await expect(page.locator("[data-seo-404s]")).toHaveText(/^\d+$/)

  await page.getByRole("link", { name: "Open SEO Bulk Editor" }).click()
  await expect(page).toHaveURL(/\/wa-admin\/tools\/seo-bulk$/)
  await page.goto("/wa-admin/tools/seo")
  await page.getByRole("link", { name: "Open 404 monitor" }).click()
  await expect(page).toHaveURL(/\/wa-admin\/tools\/redirects\?tab=404$/)
})
