import { expect, test } from "./admin-session.ts"

// Entry SEO panel and public SEO endpoints (docs/11 seo): the editor writes `data.seo`, the site
// renders title/description/canonical/open graph/robots tags, and sitemap/robots reflect it.
test("saves entry SEO fields and reflects them in head, sitemap and robots", async ({ page }) => {
  test.setTimeout(120_000)
  const title = `Burrow trail ${Date.now()}`
  await page.goto("/wa-admin/posts/new?editor=markdown")
  await page.getByRole("textbox", { name: "Add title" }).fill(title)
  await page.getByRole("textbox", { name: "Content" }).fill("A short route through the dunes.")
  await page.locator("[data-seo-panel] summary").click()
  await page.getByLabel("SEO title").fill("%title% | Tunnel notes")
  await page.getByLabel("Focus keyphrase").fill("trail report")
  await page.getByLabel("Meta description").fill("A field report from the ridge.")
  await page.getByLabel("Canonical URL").fill("/trail-report/")
  await page.getByLabel("Social title").fill("Trail report")
  await page.getByLabel("Social description").fill("Read the ridge report.")
  await page.getByLabel("Schema type").selectOption("BlogPosting")
  await page.getByLabel("Max image preview").selectOption("large")
  await page.getByLabel("Max snippet").fill("80")
  await page.getByLabel("No archive (noarchive)").check()
  await page
    .getByRole("toolbar", { name: "Editor toolbar" })
    .getByRole("button", { name: "Publish", exact: true })
    .click()
  await expect(page.getByText("Post published.")).toBeVisible()

  const permalink = await page.getByTestId("permalink").getAttribute("href")
  if (!permalink) throw new Error("the permalink is missing")

  await page.goto(permalink)
  await expect(page).toHaveTitle(`${title} | Tunnel notes`)
  await expect(page.locator('head meta[name="description"]')).toHaveAttribute(
    "content",
    "A field report from the ridge.",
  )
  await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute(
    "href",
    /\/trail-report\/$/,
  )
  await expect(page.locator('head meta[property="og:title"]')).toHaveAttribute(
    "content",
    "Trail report",
  )
  await expect(page.locator('head meta[property="og:description"]')).toHaveAttribute(
    "content",
    "Read the ridge report.",
  )
  await expect(page.locator('head meta[name="twitter:card"]')).toHaveAttribute("content", "summary")

  const entries = await (await page.request.get("/wa-api/entries?collection=posts")).json()
  const saved = (entries.data.items as { id: string; title: string }[]).find(
    (item) => item.title === title,
  )
  if (!saved) throw new Error("the saved entry is missing")
  await page.goto(`/wa-admin/posts/${saved.id}`)
  await page.locator("[data-seo-panel] summary").click()
  await expect(page.locator("[data-seo-analysis]")).toContainText("SEO score")
  await expect(page.locator('[data-seo-check="keyphrase-title"]')).toHaveAttribute(
    "data-status",
    "bad",
  )
  await expect(page.locator('[data-seo-check="content-length"]')).toHaveAttribute(
    "data-status",
    "bad",
  )

  const sitemap = await (await page.request.get("/sitemap.xml")).text()
  expect(sitemap).toContain(permalink)
  expect(sitemap).toContain("/sitemap.xsl")
  const xsl = await page.request.get("/sitemap.xsl")
  expect(xsl.status()).toBe(200)
  expect(await xsl.text()).toContain("xsl:stylesheet")
  const robots = await (await page.request.get("/robots.txt")).text()
  expect(robots).toContain("Disallow: /wa-admin/")
  expect(robots).toContain("Sitemap: ")
  expect(robots).toContain("/sitemap.xml")

  // noindex entries keep the robots meta and disappear from the sitemap.
  await page.goto("/wa-admin/posts/new?editor=markdown")
  const hiddenTitle = `${title} hidden`
  await page.getByRole("textbox", { name: "Add title" }).fill(hiddenTitle)
  await page.getByRole("textbox", { name: "Content" }).fill("Not for crawlers.")
  await page.locator("[data-seo-panel] summary").click()
  await page.getByLabel("Discourage search engines (noindex)").check()
  await page.getByLabel("Exclude from sitemap").check()
  await page
    .getByRole("toolbar", { name: "Editor toolbar" })
    .getByRole("button", { name: "Publish", exact: true })
    .click()
  await expect(page.getByText("Post published.")).toBeVisible()

  const hiddenPermalink = await page.getByTestId("permalink").getAttribute("href")
  if (!hiddenPermalink) throw new Error("the hidden permalink is missing")
  await page.goto(hiddenPermalink)
  await expect(page.locator('head meta[name="robots"]')).toHaveAttribute("content", "noindex")
  const after = await (await page.request.get("/sitemap.xml")).text()
  expect(after).not.toContain(hiddenPermalink)
})
