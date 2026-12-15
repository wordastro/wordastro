import { expect, test } from "./admin-session.ts"

// Custom Fields → Field Groups (docs/11): create a group attached to Posts, add fields in the
// editor, then save them from a new post's custom fields panel.
test("creates a field group and uses its fields on a post", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  let groupKey = ""
  let copyKey = ""
  let importedKey = ""
  let legacyKey = ""
  let entryId = ""
  try {
    await page.goto("/wa-admin/custom-fields/field-groups/new")
    await page.locator('input[name="title"]').fill("Dish details")
    await page.locator('select[name="post_type"]').selectOption("posts")

    await page.getByRole("button", { name: "+ Add Field" }).click()
    const first = page.locator("[data-field-row]").nth(0)
    await first.locator("[data-field-label]").fill("Price")
    await first.locator("[data-field-name]").fill("price")
    await first.locator("[data-field-type]").selectOption("number")

    await page.getByRole("button", { name: "+ Add Field" }).click()
    const second = page.locator("[data-field-row]").nth(1)
    await second.locator("[data-field-label]").fill("Notes")
    await second.locator("[data-field-name]").fill("notes")
    await second.locator("[data-field-type]").selectOption("textarea")
    await second.locator("[data-field-default]").fill("Default note")
    await second.locator("[data-field-width]").fill("50")
    await second.locator("[data-field-wrapper-id]").fill("notes-wrap")
    await page.getByRole("button", { name: "Save Changes" }).click()
    await page.waitForURL(/\/custom-fields\/field-groups\/group_[0-9a-f]+/)
    await expect(page.getByText("Field group saved.")).toBeVisible()
    groupKey = new URL(page.url()).pathname.split("/").pop() ?? ""
    expect(groupKey).toMatch(/^group_/)

    await page.goto("/wa-admin/custom-fields/field-groups")
    await expect(page.locator(`[data-field-group="${groupKey}"]`)).toContainText("Dish details")
    await expect(page.locator(`[data-field-group="${groupKey}"]`)).toContainText(
      "postType == posts",
    )
    await page
      .locator(`[data-field-group="${groupKey}"]`)
      .getByRole("button", { name: "Duplicate" })
      .click()
    await expect(page.locator('[role="status"]')).toContainText("Dish details copy")
    const copies = await request.get("/wa-api/plugins/custom-fields/field-groups", { headers })
    const groups = (await copies.json()).data.items as { key: string; title: string }[]
    copyKey = groups.find((item) => item.title === "Dish details copy")?.key ?? ""
    expect(copyKey).toMatch(/^group_/)
    const exported = await request.get("/wa-api/plugins/custom-fields/field-groups/export", {
      headers,
    })
    const exportedGroups = (await exported.json()).data as { key: string; title: string }[]
    const single = exportedGroups.find((item) => item.key === groupKey)
    expect(single?.title).toBe("Dish details")
    const importFile = {
      name: "fields.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify(
          exportedGroups.map((item) => ({
            ...item,
            key: `ui_${item.key}`,
            title: `${item.title} imported`,
          })),
        ),
      ),
    }
    await page.locator('[data-import-field-groups] input[name="file"]').setInputFiles(importFile)
    await page
      .locator("[data-import-field-groups]")
      .getByRole("button", { name: "Import JSON" })
      .click()
    await expect(page.locator('[role="status"]')).toContainText("Imported field groups")
    const afterImport = await request.get("/wa-api/plugins/custom-fields/field-groups", { headers })
    const importedGroups = (await afterImport.json()).data.items as { key: string; title: string }[]
    importedKey =
      importedGroups.find((item) => item.title === "Dish details copy imported")?.key ?? ""
    expect(importedKey).toMatch(/^group_/)
    const legacyFile = {
      name: "legacy-fields.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify([
          {
            key: "group_legacy_ui",
            title: "Legacy imported",
            active: true,
            location: [[{ param: "post_type", operator: "==", value: "posts" }]],
            fields: [
              { key: "field_legacy_ui", label: "Launch", name: "launch", type: "date_picker" },
            ],
          },
        ]),
      ),
    }
    await page.locator('[data-import-legacy] input[name="file"]').setInputFiles(legacyFile)
    await page
      .locator("[data-import-legacy]")
      .getByRole("button", { name: "Import legacy JSON" })
      .click()
    await expect(page.locator('[role="status"]')).toContainText("Imported legacy field groups")
    const afterLegacy = await request.get("/wa-api/plugins/custom-fields/field-groups", { headers })
    const legacyGroups = (await afterLegacy.json()).data.items as { key: string; title: string }[]
    legacyKey = legacyGroups.find((item) => item.title === "Legacy imported")?.key ?? ""
    expect(legacyKey).toMatch(/^group_/)

    await page.goto("/wa-admin/posts/new")
    await page.getByLabel("Add title").fill("Field group post")
    const panel = page.locator("[data-entry-fields]")
    await expect(panel).toBeVisible()
    await expect(panel).toContainText("Dish details")
    const notesWrapper = panel.locator("#notes-wrap")
    await expect(notesWrapper).toBeVisible()
    await expect(notesWrapper).toHaveClass(/md:basis-\(--wa-field-width\)/)
    await expect(notesWrapper).toContainText("Notes")
    await expect(panel.locator("#field-notes")).toHaveValue("Default note")
    await panel.locator("#field-price").fill("14")
    await panel.locator("#field-notes").fill("Fresh bread")
    await page.getByRole("button", { name: "Save draft" }).click()
    await expect(page.getByText(/draft saved\./i)).toBeVisible()
    entryId = new URL(page.url()).pathname.split("/").pop() ?? ""
    const read = await request.get(`/wa-api/entries/${entryId}`, { headers })
    const saved = (await read.json()).data as { data: Record<string, unknown> }
    expect(saved.data).toMatchObject({ price: 14, notes: "Fresh bread" })
  } finally {
    const jsonHeaders = { ...headers, "Content-Type": "application/json" }
    for (const key of [groupKey, copyKey, importedKey, legacyKey]) {
      if (!key) continue
      await request.delete(`/wa-api/plugins/custom-fields/field-groups/${key}`, {
        headers: jsonHeaders,
      })
    }
    if (entryId) {
      await request.delete(`/wa-api/entries/${entryId}`, { headers: jsonHeaders })
      await request.delete(`/wa-api/entries/${entryId}?permanent=1`, { headers: jsonHeaders })
    }
  }
})
