import { expect, test } from "./admin-session.ts"

// Appearance → Widgets: the editor loads each theme widget area as a card; adding a Paragraph
// block into Sidebar, pressing Update and reloading keeps it. The original widgets are restored.
test("adds a Paragraph block to Sidebar, saves and restores widgets", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  type AreaRow = { name: string; revision: number; widgets: { content: unknown }[] }
  const readAreas = async () => {
    const response = await request.get("/wa-api/widget-areas", { headers })
    expect(response.status(), await response.text()).toBe(200)
    return ((await response.json()) as { data: AreaRow[] }).data
  }
  const rows = await readAreas()
  const backup = {
    areas: Object.fromEntries(
      rows.map((row) => [row.name, row.widgets.map((w) => w.content).filter((c) => c != null)]),
    ),
  }
  try {
    await page.goto("/wa-admin/appearance/widgets")
    await expect(page.locator("[data-widgets-editor]")).toBeVisible()
    const sidebar = page.locator('[data-widget-area="sidebar"]')
    await expect(sidebar).toBeVisible()
    await expect(page.locator('[data-widget-area="footer"]')).toBeVisible()
    await expect(page.getByRole("tab", { name: "Widget Areas" })).toBeVisible()
    const before = await sidebar.locator('[data-type="core/paragraph"]').count()

    await sidebar.getByRole("button", { name: "Add block" }).first().click()
    const inserter = page.locator('section[aria-label="Block inserter"]')
    await expect(inserter).toBeVisible()
    await inserter.getByRole("button", { name: "Paragraph", exact: true }).click()
    const blocks = sidebar.locator('[data-type="core/paragraph"]')
    await expect(blocks).toHaveCount(before + 1)
    await expect(page.getByRole("region", { name: "Widgets footer" })).toContainText("Paragraph")
    const text = `Live preview widget ${Date.now()}`
    const added = blocks.last()
    await added.getByRole("textbox", { name: "Paragraph" }).click()
    await page.keyboard.type(text)
    await expect(added).toContainText(text)

    await page.getByRole("tab", { name: "Widget Areas" }).click()
    await page.getByRole("button", { name: "Manage with live preview" }).click()
    const preview = page.getByRole("dialog", { name: "Live preview" })
    await expect(preview).toBeVisible()
    const frame = preview.frameLocator("iframe[title='Live preview']")
    await expect(frame.getByText(text)).toBeVisible({ timeout: 15_000 })
    await preview.getByRole("button", { name: "Close" }).click()
    await expect(preview).toBeHidden()

    const update = page.getByRole("button", { name: "Update", exact: true })
    await expect(update).toBeEnabled()
    await update.click()
    await expect(page.getByText("Widgets saved.")).toBeVisible()

    await page.reload()
    await expect(
      page.locator('[data-widget-area="sidebar"] [data-type="core/paragraph"]'),
    ).toHaveCount(before + 1)
  } finally {
    const fresh = await readAreas()
    const revisions = Object.fromEntries(fresh.map((row) => [row.name, row.revision]))
    const restore = await request.put("/wa-api/widget-areas", {
      headers: { ...headers, "Content-Type": "application/json" },
      data: { ...backup, revisions },
    })
    expect(restore.status(), await restore.text()).toBe(200)
  }
})
