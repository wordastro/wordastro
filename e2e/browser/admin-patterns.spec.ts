import { expect, test } from "./admin-session.ts"

// Appearance → Patterns (docs/21 §5): stored patterns can be toggled between synced/unsynced
// and deleted from the admin screen.
test("lists, toggles and deletes a stored pattern", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const title = `Pattern admin ${Date.now()}`
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
  const created = await request.post("/wa-api/patterns", {
    headers,
    data: {
      title,
      synced: true,
      content: [
        {
          _type: "core/paragraph",
          _key: "p1",
          _version: 1,
          attrs: { text: { spans: [{ text: "Pattern text" }] } },
        },
      ],
    },
  })
  expect(created.status(), await created.text()).toBe(201)
  const id = (await created.json()).data.id as string
  let themeCopyId = ""
  try {
    await page.goto("/wa-admin/appearance/patterns")
    await page.getByRole("link", { name: "All template parts" }).click()
    await expect(page).toHaveURL(/parts=all/)
    await expect(page.getByRole("heading", { name: "All Template Parts", level: 2 })).toBeVisible()
    await expect(page.locator("[data-template-part]")).toHaveCount(4)
    await page.getByRole("link", { name: /^Header/ }).click()
    await expect(page.locator("[data-template-part]")).toHaveCount(2)
    await page.getByRole("link", { name: /^Banners/ }).click()
    await expect(page).toHaveURL(/cat=Banners/)
    await expect(page.getByText("Bold sections designed to showcase key content.")).toBeVisible()
    await page.getByRole("link", { name: "All patterns" }).click()
    await expect(page.locator(`[data-pattern="${id}"]`)).toBeVisible()
    const themeCard = page.locator('[data-pattern="theme-about"]')
    await expect(themeCard).toContainText("About Row")
    await expect(page.locator("[data-patterns-sidebar]")).toContainText("About")
    await themeCard.getByRole("button", { name: "Duplicate" }).click()
    await expect(page.locator('[role="status"]')).toContainText("About Row copy")
    const afterDuplicate = await request.get("/wa-api/patterns", { headers })
    const copies = (await afterDuplicate.json()).data as { id: string; title: string }[]
    themeCopyId = copies.find((item) => item.title === "About Row copy")?.id ?? ""
    expect(themeCopyId).toBeTruthy()
    const row = page.locator(`[data-pattern="${id}"]`)
    await expect(row).toContainText(title)
    await expect(row).toContainText("Synced")
    await row.getByRole("button", { name: "Make unsynced" }).click()
    await expect(page.getByText("Pattern updated.")).toBeVisible()
    await expect(row).toContainText("Unsynced")
    const detail = await request.get(`/wa-api/patterns/${id}`, { headers })
    expect((await detail.json()).data.synced).toBe(false)
    await row.getByRole("link", { name: "Edit" }).click()
    await expect(page.getByRole("heading", { name: "Edit Pattern" })).toBeVisible()
    const titleInput = page.locator('input[name="title"]')
    await expect(titleInput).toHaveValue(title)
    await titleInput.fill(`${title} edited`)
    await page.getByRole("button", { name: "Save Changes" }).click()
    await expect(page.getByText("Pattern saved.")).toBeVisible()
    await expect(page.locator('input[name="title"]')).toHaveValue(`${title} edited`)
    const updated = await request.get(`/wa-api/patterns/${id}`, { headers })
    expect((await updated.json()).data.title).toBe(`${title} edited`)
    await page.goto("/wa-admin/appearance/patterns")
    const editedRow = page.locator(`[data-pattern="${id}"]`)
    await editedRow.getByRole("button", { name: "Duplicate" }).click()
    await expect(page.locator('[role="status"]')).toContainText(`${title} edited copy`)
    const list = await request.get("/wa-api/patterns", { headers })
    const patterns = ((await list.json()) as { data: { id: string; title: string }[] }).data
    const copy = patterns.find((item) => item.title === `${title} edited copy`)
    expect(copy).toBeTruthy()
    if (copy) {
      await request.delete(`/wa-api/patterns/${copy.id}`, {
        headers: { ...headers, "Content-Type": "application/json" },
      })
    }
    await editedRow.getByRole("button", { name: "Delete" }).click()
    await expect(page.getByText("Pattern deleted.")).toBeVisible()
    await expect(row).toHaveCount(0)
  } finally {
    for (const patternId of [id, themeCopyId]) {
      if (!patternId) continue
      await request.delete(`/wa-api/patterns/${patternId}`, {
        headers: { ...headers, "Content-Type": "application/json" },
      })
    }
  }
})

test("creates a user pattern from the Patterns Design shell", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const title = `Created pattern ${Date.now()}`
  let createdId = ""
  try {
    await page.setViewportSize({ width: 1600, height: 920 })
    await page.goto("/wa-admin/appearance/patterns")
    await page.getByRole("link", { name: "Add Pattern" }).click()
    await expect(page).toHaveURL(/\/wa-admin\/appearance\/patterns\/new$/)
    await expect(page.locator("[data-design-shell]")).toBeVisible()
    await expect(page.locator("[data-pattern-edit-sidebar]")).toBeVisible()
    await page.locator('input[name="title"]').fill(title)
    await page.getByRole("button", { name: "Create Pattern" }).click()
    await expect(page).toHaveURL(/\/wa-admin\/appearance\/patterns\/[0-9A-Z]+\?message=created$/)
    await expect(page.getByText("Pattern saved.")).toBeVisible()
    createdId = new URL(page.url()).pathname.split("/").pop() ?? ""
    const listed = (await (await request.get("/wa-api/patterns", { headers })).json()).data as {
      id: string
      title: string
    }[]
    expect(listed.some((pattern) => pattern.title === title)).toBe(true)
  } finally {
    if (createdId) {
      await request.delete(`/wa-api/patterns/${createdId}`, {
        headers: { ...headers, "Content-Type": "application/json" },
      })
    }
  }
})
