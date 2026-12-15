import { expect, test } from "@playwright/test"

// Public RSS feed (docs/05): the seeded post is listed and the home page advertises the feed.
test("serves the RSS feed and links it from public pages", async ({ page }) => {
  const response = await page.request.get("/feed.xml")
  expect(response.status()).toBe(200)
  expect(response.headers()["content-type"]).toContain("application/rss+xml")
  const xml = await response.text()
  expect(xml).toContain('<rss version="2.0"')
  expect(xml).toContain("<channel>")
  expect(xml).toContain("<item>")
  expect(xml).toContain("<pubDate>")

  await page.goto("/")
  await expect(
    page.locator('head link[rel="alternate"][type="application/rss+xml"]'),
  ).toHaveAttribute("href", "/feed.xml")
})
