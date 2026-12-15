import { expect, test } from "./admin-session.ts"

// AI assistant quick action (docs/09 §2.4): "Add new page" creates a real draft page in Pages.
test("creates a draft page from the AI assistant quick action", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const before = await request.get("/wa-api/entries?collection=pages", { headers })
  const beforeIds = new Set(
    ((await before.json()).data.items as { id: string }[]).map((entry) => entry.id),
  )
  await page.goto("/wa-admin/appearance/editor")
  await page.getByRole("button", { name: "AI assistant" }).click()
  const panel = page.locator('aside[aria-label="AI assistant"]')
  await panel.getByRole("button", { name: "Add new page" }).click()
  await expect(panel.getByText(/Created a draft page/)).toBeVisible({ timeout: 10_000 })
  const after = await request.get("/wa-api/entries?collection=pages", { headers })
  const created = ((await after.json()).data.items as { id: string; title: string | null }[]).find(
    (entry) => !beforeIds.has(entry.id),
  )
  expect(created?.title).toBe("New page")
  if (created) {
    const jsonHeaders = { ...headers, "Content-Type": "application/json" }
    await request.delete(`/wa-api/entries/${created.id}`, { headers: jsonHeaders })
    await request.delete(`/wa-api/entries/${created.id}?permanent=1`, { headers: jsonHeaders })
  }
})

test("creates a draft post from the AI assistant quick action", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const before = await request.get("/wa-api/entries?collection=posts", { headers })
  const beforeIds = new Set(
    ((await before.json()).data.items as { id: string }[]).map((entry) => entry.id),
  )
  await page.goto("/wa-admin/appearance/editor")
  await page.getByRole("button", { name: "AI assistant" }).click()
  const panel = page.locator('aside[aria-label="AI assistant"]')
  await panel.getByRole("button", { name: "Add new post" }).click()
  await expect(panel.getByText(/Created a draft post/)).toBeVisible({ timeout: 10_000 })
  const after = await request.get("/wa-api/entries?collection=posts", { headers })
  const created = ((await after.json()).data.items as { id: string; title: string | null }[]).find(
    (entry) => !beforeIds.has(entry.id),
  )
  expect(created?.title).toBe("New post")
  if (created) {
    const jsonHeaders = { ...headers, "Content-Type": "application/json" }
    await request.delete(`/wa-api/entries/${created.id}`, { headers: jsonHeaders })
    await request.delete(`/wa-api/entries/${created.id}?permanent=1`, { headers: jsonHeaders })
  }
})

test("duplicates a section from the section toolbar", async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto("/wa-admin/appearance/editor")
  const canvas = page.frameLocator("iframe[title='Editor canvas']")
  const groups = canvas.locator("[data-wa-type='core/group']", { hasText: "Services" })
  await expect(groups).toHaveCount(1)
  await groups
    .first()
    .locator("div")
    .first()
    .click({ position: { x: 4, y: 4 } })
  await canvas.getByRole("button", { name: "Duplicate" }).click()
  await expect(groups).toHaveCount(2)
  await canvas
    .locator("[data-wa-design]")
    .evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await canvas.getByRole("button", { name: "Delete" }).click()
  await expect(groups).toHaveCount(1)
})

test("shows the AI Access MCP endpoint and tools", async ({ page }) => {
  await page.goto("/wa-admin/tools/ai-access")
  await expect(page.getByRole("heading", { name: "AI Access" })).toBeVisible()
  await expect(page.locator("[data-mcp-endpoint]")).toContainText("/wa-api/mcp")
  await expect(page.locator("[data-mcp-tools]")).toContainText("site.getInfo")
  await expect(page.locator("[data-mcp-remote]")).toContainText("/wa-api/mcp")
  await expect(page.locator("[data-mcp-remote]")).toContainText('"Authorization": "Bearer wa_..."')
  await expect(page.locator("[data-mcp-bridge]")).toContainText("packages/mcp/src/bridge.ts")
  await expect(page.locator("[data-mcp-skill]")).toHaveAttribute("href", "/wa-api/mcp/skill")
  await expect(page.locator("[data-mcp-skill]")).toContainText("Download site builder skill")
})

test("edits core block attributes from the block settings panel", async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto("/wa-admin/appearance/editor")
  const canvas = page.frameLocator("iframe[title='Editor canvas']")
  const group = canvas.locator("[data-wa-type='core/group']", { hasText: "Services" }).first()
  await expect(group).toHaveCount(1)
  await group
    .locator("div")
    .first()
    .click({ position: { x: 4, y: 4 } })
  await page
    .getByRole("toolbar", { name: "Editor toolbar" })
    .getByRole("button", { name: "Settings" })
    .click()
  const panel = page.locator('aside[aria-label="Block settings"]')
  await panel.getByLabel("HTML element").selectOption("section")
  await expect(canvas.locator("[data-wa-type='core/group'] section").first()).toBeVisible()
  await panel.getByLabel("HTML element").selectOption("div")
  await expect(canvas.locator("[data-wa-type='core/group'] section")).toHaveCount(0)
})
