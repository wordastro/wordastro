import { expect, test } from "./admin-session.ts"

// Custom Fields conditional logic (docs/11 §7): the field group editor stores a rule, the entry
// form hides conditional fields, and hidden required fields are skipped by server validation.
test("shows, hides and validates conditional custom fields", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(`page: ${error.message}`))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`)
  })
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  let groupKey = ""
  let entryId = ""
  let apiEntryId = ""

  try {
    await page.goto("/wa-admin/custom-fields/field-groups/new")
    await page.locator('input[name="title"]').fill("Conditional details")
    await page.locator('select[name="post_type"]').selectOption("posts")

    await page.getByRole("button", { name: "+ Add Field" }).click()
    const status = page.locator("[data-field-row]").nth(0)
    await status.locator("[data-field-label]").fill("Status")
    await status.locator("[data-field-name]").fill("status")
    await status.locator("[data-field-type]").selectOption("select")
    await status.locator("[data-field-options]").fill("ok, warning")

    await page.getByRole("button", { name: "+ Add Field" }).click()
    const note = page.locator("[data-field-row]").nth(1)
    await note.locator("[data-field-label]").fill("Warning note")
    await note.locator("[data-field-name]").fill("warning_note")
    await note.locator("[data-field-type]").selectOption("text")
    await note.locator("[data-field-required]").check()
    await note.locator("[data-field-cond-field]").fill("status")
    await note.locator("[data-field-cond-op]").selectOption("==")
    await note.locator("[data-field-cond-value]").fill("warning")

    await page.getByRole("button", { name: "Save Changes" }).click()
    await page.waitForURL(/\/custom-fields\/field-groups\/group_[0-9a-f]+/)
    await expect(page.getByText("Field group saved.")).toBeVisible()
    groupKey = new URL(page.url()).pathname.split("/").pop() ?? ""
    expect(groupKey).toMatch(/^group_/)
    await expect(page.locator("[data-field-cond-field]").nth(1)).toHaveValue("status")

    await page.goto("/wa-admin/posts/new")
    await page.getByLabel("Add title").fill("Conditional post")
    const noteField = page.locator('[data-entry-field="warning_note"]')
    const statusSelect = page.locator("#field-status")
    await expect(noteField).toBeHidden()
    await statusSelect.selectOption("warning")
    await expect(noteField).toBeVisible()
    await statusSelect.selectOption("ok")
    await expect(noteField).toBeHidden()
    await page.getByRole("button", { name: "Save draft" }).click()
    await expect(page.getByText(/draft saved\./i)).toBeVisible()
    entryId = new URL(page.url()).pathname.split("/").pop() ?? ""

    const missingNote = await request.post(`${origin}/wa-api/entries`, {
      headers,
      data: {
        collection: "posts",
        title: "Missing warning",
        slug: `warning-${Date.now()}`,
        contentFormat: "markdown",
        content: "Body",
        data: { status: "warning" },
      },
    })
    expect(missingNote.status()).toBe(422)
    const missingBody = (await missingNote.json()) as {
      error?: { fields?: Record<string, string> }
    }
    expect(missingBody.error?.fields?.warning_note).toBeTruthy()

    const validNote = await request.post(`${origin}/wa-api/entries`, {
      headers,
      data: {
        collection: "posts",
        title: "With warning",
        slug: `warning-ok-${Date.now()}`,
        contentFormat: "markdown",
        content: "Body",
        data: { status: "warning", warning_note: "Check this" },
      },
    })
    expect(validNote.status(), await validNote.text()).toBe(201)
    apiEntryId = ((await validNote.json()) as { data: { id: string } }).data.id
    const hiddenOk = await request.patch(`${origin}/wa-api/entries/${apiEntryId}`, {
      headers,
      data: { data: { status: "ok" } },
    })
    expect(hiddenOk.status(), await hiddenOk.text()).toBe(200)
    expect(errors).toEqual([])
  } finally {
    const jsonHeaders = { ...headers, "Content-Type": "application/json" }
    for (const id of [entryId, apiEntryId]) {
      if (!id) continue
      await request.delete(`${origin}/wa-api/entries/${id}`, { headers: jsonHeaders })
      await request.delete(`${origin}/wa-api/entries/${id}?permanent=1`, { headers: jsonHeaders })
    }
    if (groupKey) {
      await request.delete(`${origin}/wa-api/plugins/custom-fields/field-groups/${groupKey}`, {
        headers: jsonHeaders,
      })
    }
  }
})
