import { expect, test } from "./admin-session.ts"

// 404 Monitor ignore patterns and bot filtering (docs/11 seo §4.1/§10): skipped misses never
// appear in the monitor, while normal misses do.
test("skips ignored and bot 404s in the monitor", async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const stamp = Date.now()
  const normal = `/monitor-normal-${stamp}/`
  const ignored = `/private-miss-${stamp}/`
  const suffix = `/suffix-ignored-${stamp}`
  const bot = `/bot-miss-${stamp}/`
  const browser = "Mozilla/5.0 (X11; Linux x86_64) Firefox/128.0"

  await page.goto("/wa-admin/settings/seo")
  const ignore = page.getByLabel("404 monitor ignore patterns")
  const limit = page.getByLabel("404 monitor row limit")
  const ignoreOriginal = await ignore.inputValue()
  const limitOriginal = await limit.inputValue()
  try {
    await ignore.fill(`/private-*\n*${suffix.split("-").slice(-2).join("-")}`)
    await limit.fill("500")
    await page.getByRole("button", { name: "Save Changes" }).click()
    await expect(page.getByText("Settings saved.")).toBeVisible()
  } catch (error) {
    await page.goto("/wa-admin/settings/seo")
    await ignore.fill(ignoreOriginal)
    await limit.fill(limitOriginal)
    await page.getByRole("button", { name: "Save Changes" }).click()
    throw error
  }

  try {
    for (const [path, userAgent] of [
      [normal, browser],
      [ignored, browser],
      [bot, "Googlebot/2.1 (+http://www.google.com/bot.html)"],
    ] as const) {
      const response = await page.request.get(path, {
        headers: { ...headers, "User-Agent": userAgent },
      })
      expect(response.status()).toBe(404)
    }
    await page.goto("/wa-admin/tools/redirects?tab=404")
    const rows = page.locator("[data-404-row]")
    await expect(rows.filter({ hasText: normal })).toHaveCount(1)
    await expect(rows.filter({ hasText: ignored })).toHaveCount(0)
    await expect(rows.filter({ hasText: bot })).toHaveCount(0)
  } finally {
    await page.goto("/wa-admin/settings/seo")
    await page.getByLabel("404 monitor ignore patterns").fill(ignoreOriginal)
    await page.getByLabel("404 monitor row limit").fill(limitOriginal)
    await page.getByRole("button", { name: "Save Changes" }).click()
    await expect(page.getByText("Settings saved.")).toBeVisible()
  }
})
