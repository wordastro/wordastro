import { expect, test } from "./admin-session.ts"

// Appearance → Pages (site editor reference SE04): page list inside the Design shell with status
// filters, search, Add Page and the live preview.
test("lists and filters pages inside the Design shell", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const title = `Design page ${Date.now()}`
  const created = await request.post(`${origin}/wa-api/entries`, {
    headers,
    data: { collection: "pages", title, contentFormat: "markdown", content: "Page body" },
  })
  expect(created.status(), await created.text()).toBe(201)
  const entry = (await created.json()).data as { id: string }
  try {
    await page.setViewportSize({ width: 1600, height: 920 })
    await page.goto("/wa-admin/appearance/pages")
    await expect(page.locator("[data-pages-sidebar]")).toBeVisible()
    await expect(page.getByRole("heading", { name: "Pages", level: 2 })).toBeVisible()
    await expect(page.getByRole("link", { name: "Add Page" })).toBeVisible()
    await expect(page.locator("iframe[data-pages-preview]")).toBeVisible()
    const row = page.locator(`[data-page-row="${entry.id}"]`)
    await expect(row).toContainText(title)
    await expect(row).toContainText("Draft")

    await row.getByRole("link", { name: title, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`page=${entry.id}`))
    await expect(page.locator("iframe[data-pages-preview]")).toHaveAttribute("src", /\?p=/)
    const preview = page.frameLocator("iframe[data-pages-preview]")
    await expect(preview.getByRole("heading", { level: 1, name: title })).toBeVisible({
      timeout: 10_000,
    })
    await expect(page.locator(`[data-page-row="${entry.id}"]`)).toHaveAttribute(
      "data-selected",
      "true",
    )
    await expect(page.getByRole("link", { name: "Edit", exact: true })).toHaveAttribute(
      "href",
      `/wa-admin/appearance/pages/${entry.id}`,
    )
    await page.goto(`/wa-admin/appearance/pages/${entry.id}`)
    await expect(page.locator("[data-design-shell]")).toBeVisible()
    await expect(page.locator("[data-pages-sidebar]")).toBeVisible()
    await expect(page.locator("[data-page-editor-panel]")).toBeVisible()
    await expect(page.locator("[data-block-editor]")).toBeVisible()
    await page.getByRole("link", { name: "Markdown / MDX" }).click()
    await expect(page).toHaveURL(/editor=markdown/)
    await expect(page.locator("[data-markdown-editor]")).toBeVisible()
    await expect(page.locator("[data-carta-editor]")).toBeVisible()

    await page.goto("/wa-admin/appearance/pages")
    await page.getByRole("link", { name: "Published", exact: true }).click()
    await expect(page).toHaveURL(/status=published/)
    await expect(row).toHaveCount(0)
    await page.getByRole("link", { name: "Drafts", exact: true }).click()
    await expect(page).toHaveURL(/status=draft/)
    await expect(row).toContainText(title)

    await page.getByRole("searchbox", { name: "Search pages" }).fill("no-such-page-xyz")
    await page.getByRole("searchbox", { name: "Search pages" }).press("Enter")
    await expect(page.getByText("No pages found.")).toBeVisible()
  } finally {
    await request.delete(`${origin}/wa-api/entries/${entry.id}`, {
      headers: { ...headers, "Content-Type": "application/json" },
    })
    await request.delete(`${origin}/wa-api/entries/${entry.id}?permanent=1`, {
      headers: { ...headers, "Content-Type": "application/json" },
    })
  }
})

test("creates a new page from the Pages Design shell", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const title = `New design page ${Date.now()}`
  let pageId = ""
  try {
    await page.setViewportSize({ width: 1600, height: 920 })
    await page.goto("/wa-admin/appearance/pages")
    await page.getByRole("link", { name: "Add Page" }).click()
    await expect(page).toHaveURL(/\/wa-admin\/appearance\/pages\/new$/)
    await expect(page.locator("[data-pages-sidebar]")).toBeVisible()
    await expect(page.locator("[data-page-editor-panel]")).toBeVisible()
    await expect(page.locator("[data-block-editor]")).toBeVisible()
    await page.getByRole("textbox", { name: "Add title" }).fill(title)
    await page.getByRole("button", { name: "Save draft" }).click()
    await expect(page.getByText(/draft saved\./i)).toBeVisible()
    await expect(page).toHaveURL(/\/wa-admin\/appearance\/pages\/[0-9A-Z]+\?message=saved$/)
    pageId = new URL(page.url()).pathname.split("/").pop() ?? ""
    const stored = await request.get(`/wa-api/entries/${pageId}`, { headers })
    const data = (await stored.json()).data as { title: string; collection: string }
    expect(data).toMatchObject({ title, collection: "pages" })
  } finally {
    if (pageId) {
      const jsonHeaders = { ...headers, "Content-Type": "application/json" }
      await request.delete(`/wa-api/entries/${pageId}`, { headers: jsonHeaders })
      await request.delete(`/wa-api/entries/${pageId}?permanent=1`, { headers: jsonHeaders })
    }
  }
})
