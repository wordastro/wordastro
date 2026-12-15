import { expect, test } from "./admin-session.ts"

// Tools → SEO Bulk Editor (docs/11 seo §10): one row saves focus keyphrase, title and description
// into `entries.data.seo` without opening the full editor.
test("edits search details for an entry in the bulk editor", async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const title = `Bulk search ${Date.now()}`
  const created = await page.request.post("/wa-api/entries", {
    headers,
    data: {
      collection: "posts",
      title,
      slug: `bulk-search-${Date.now()}`,
      contentFormat: "markdown",
      content: "## Ridge notes\n\nA short field report.",
    },
  })
  expect(created.status(), await created.text()).toBe(201)
  const entry = (await created.json()).data as { id: string }

  try {
    await page.goto("/wa-admin/tools/seo-bulk")
    const row = page.locator(`[data-seo-bulk-row][data-entry-id="${entry.id}"]`)
    await expect(row).toContainText(title)
    await row.locator('input[name="focus"]').fill("ridge notes")
    await row.locator('input[name="title"]').fill("%title% | Field notes")
    await row.locator('input[name="desc"]').fill("Notes from the ridge.")
    await row.getByRole("button", { name: "Save" }).click()
    await expect(page.getByText("Search details saved.")).toBeVisible()

    const stored = await page.request.get(`/wa-api/entries/${entry.id}`, { headers })
    const data = (await stored.json()).data as { data: { seo: Record<string, unknown> } }
    expect(data.data.seo).toMatchObject({
      focusKeyphrase: "ridge notes",
      title: "%title% | Field notes",
      description: "Notes from the ridge.",
    })
    const savedRow = page.locator(`[data-seo-bulk-row][data-entry-id="${entry.id}"]`)
    await expect(savedRow.locator('input[name="focus"]')).toHaveValue("ridge notes")
    await expect(savedRow.locator("[data-seo-score]")).not.toHaveText("—")
  } finally {
    await page.request.delete(`/wa-api/entries/${entry.id}`, {
      headers: { ...headers, "Content-Type": "application/json" },
    })
    await page.request.delete(`/wa-api/entries/${entry.id}?permanent=1`, {
      headers: { ...headers, "Content-Type": "application/json" },
    })
  }
})
