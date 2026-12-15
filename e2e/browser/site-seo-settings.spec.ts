import { expect, test } from "./admin-session.ts"

// Settings → SEO (docs/11 seo): homepage appearance, verification codes and the virtual
// robots.txt reach the public site and its machine-readable endpoints.
test("saves SEO settings and applies them to the site, robots.txt and llms.txt", async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.goto("/wa-admin/settings/seo")
  const separator = page.getByLabel("Title separator")
  const separatorOriginal = await separator.inputValue()
  await separator.selectOption("·")
  await page.getByLabel("Homepage SEO title").fill("%sitename% %sep% Ridge notes")
  await page.getByLabel("Homepage meta description").fill("Ridge field notes.")
  await page.getByLabel("Google verification code").fill("google-token")
  await page.getByLabel("Bing verification code").fill("bing-token")
  await page.getByLabel("Default social image").fill("https://example.com/card.png")
  await page.getByLabel("Site entity name").fill("Ridge Trail")
  await page.getByLabel("Site entity logo URL").fill("https://example.com/logo.png")
  await page
    .getByLabel("Social profile URLs")
    .fill("https://x.com/ridgetrail\nhttps://github.com/ridgetrail")
  await page.getByLabel("Custom robots.txt").fill("User-agent: *\nAllow: /search")
  await page.getByRole("button", { name: "Save Changes" }).click()
  await expect(page.getByText("Settings saved.")).toBeVisible()

  await page.goto("/")
  await expect(page).toHaveTitle(/ · Ridge notes$/)
  await expect(page.locator('head meta[name="description"]')).toHaveAttribute(
    "content",
    "Ridge field notes.",
  )
  await expect(page.locator('head meta[name="google-site-verification"]')).toHaveAttribute(
    "content",
    "google-token",
  )
  await expect(page.locator('head meta[name="msvalidate.01"]')).toHaveAttribute(
    "content",
    "bing-token",
  )
  await expect(page.locator('head meta[name="twitter:card"]')).toHaveAttribute(
    "content",
    "summary_large_image",
  )
  await expect(page.locator('head meta[property="og:image"]')).toHaveAttribute(
    "content",
    "https://example.com/card.png",
  )
  await expect(page.locator('head meta[name="twitter:image"]')).toHaveAttribute(
    "content",
    "https://example.com/card.png",
  )

  const graph = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').first().textContent()) ?? "{}",
  ) as { "@graph": Record<string, unknown>[] }
  const website = graph["@graph"].find((node) => node["@type"] === "WebSite")
  const organization = graph["@graph"].find((node) => node["@type"] === "Organization")
  expect(website?.["@id"]).toContain("/#website")
  expect(organization).toMatchObject({
    name: "Ridge Trail",
    logo: "https://example.com/logo.png",
    sameAs: ["https://x.com/ridgetrail", "https://github.com/ridgetrail"],
  })
  expect(graph["@graph"].some((node) => node["@type"] === "WebPage")).toBe(true)

  const robots = await (await page.request.get("/robots.txt")).text()
  expect(robots).toContain("Allow: /search")
  expect(robots).toContain("Sitemap: ")
  const llms = await (await page.request.get("/llms.txt")).text()
  expect(llms).toContain("## Pages")
  expect(llms).toContain("/hello-world/")

  // Restore the defaults so later specs see the seeded appearance.
  await page.goto("/wa-admin/settings/seo")
  await page.getByLabel("Title separator").selectOption(separatorOriginal)
  await page.getByLabel("Homepage SEO title").fill("")
  await page.getByLabel("Homepage meta description").fill("")
  await page.getByLabel("Google verification code").fill("")
  await page.getByLabel("Bing verification code").fill("")
  await page.getByLabel("Default social image").fill("")
  await page.getByLabel("Site entity name").fill("")
  await page.getByLabel("Site entity logo URL").fill("")
  await page.getByLabel("Social profile URLs").fill("")
  await page.getByLabel("Custom robots.txt").fill("")
  await page.getByRole("button", { name: "Save Changes" }).click()
  await expect(page.getByText("Settings saved.")).toBeVisible()
})
