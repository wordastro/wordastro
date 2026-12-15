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

// The editor stores OR groups of AND rules; the entry form shows the field when any group matches.
test("edits multi-rule conditional groups", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  let groupKey = ""
  let entryId = ""
  try {
    await page.goto("/wa-admin/custom-fields/field-groups/new")
    await page.locator('input[name="title"]').fill("Grouped conditions")
    await page.locator('select[name="post_type"]').selectOption("posts")

    const addField = async (label: string, name: string, type: string, options = "") => {
      await page.getByRole("button", { name: "+ Add Field" }).click()
      const row = page.locator("[data-field-row]").last()
      await row.locator("[data-field-label]").fill(label)
      await row.locator("[data-field-name]").fill(name)
      await row.locator("[data-field-type]").selectOption(type)
      if (options) await row.locator("[data-field-options]").fill(options)
      return row
    }
    await addField("Status", "group_status", "select", "ok, warning, blocked")
    await addField("Severity", "group_severity", "select", "low, high")
    const note = await addField("Note", "group_note", "text")
    await note.locator("[data-field-required]").check()
    await note.locator("[data-field-cond-field]").fill("group_status")
    await note.locator("[data-field-cond-op]").selectOption("==")
    await note.locator("[data-field-cond-value]").fill("warning")
    await note.locator("[data-add-cond-rule]").click()
    const andRule = note.locator("[data-cond-extra] [data-cond-rule]").last()
    await andRule.locator("[data-cond-field]").fill("group_severity")
    await andRule.locator("[data-cond-op]").selectOption("==")
    await andRule.locator("[data-cond-value]").fill("high")
    await note.locator("[data-add-cond-group]").click()
    const orGroup = note.locator("[data-cond-group]").last()
    await orGroup.locator("[data-cond-field]").fill("group_status")
    await orGroup.locator("[data-cond-op]").selectOption("==")
    await orGroup.locator("[data-cond-value]").fill("blocked")

    await page.getByRole("button", { name: "Save Changes" }).click()
    await page.waitForURL(/\/custom-fields\/field-groups\/group_[0-9a-f]+/)
    groupKey = new URL(page.url()).pathname.split("/").pop() ?? ""
    const saved = await request.get(
      `${origin}/wa-api/plugins/custom-fields/field-groups/${groupKey}`,
      { headers },
    )
    const group = (await saved.json()).data as {
      fields: { name: string; conditionalLogic?: { field: string }[][] }[]
    }
    const noteField = group.fields.find((field) => field.name === "group_note")
    expect(noteField?.conditionalLogic).toHaveLength(2)
    expect(noteField?.conditionalLogic?.[0]).toHaveLength(2)
    expect(noteField?.conditionalLogic?.[1]?.[0]?.field).toBe("group_status")

    await page.goto("/wa-admin/posts/new")
    await page.getByLabel("Add title").fill("Grouped conditional post")
    const noteInput = page.locator('[data-entry-field="group_note"]')
    await expect(noteInput).toBeHidden()
    await page.locator("#field-group_status").selectOption("warning")
    await expect(noteInput).toBeHidden()
    await page.locator("#field-group_severity").selectOption("high")
    await expect(noteInput).toBeVisible()
    await page.locator("#field-group_severity").selectOption("low")
    await expect(noteInput).toBeHidden()
    await page.locator("#field-group_status").selectOption("blocked")
    await expect(noteInput).toBeVisible()
    await noteInput.locator("input, textarea, select").first().fill("Check the ridge")
    await page.getByRole("button", { name: "Save draft" }).click()
    await expect(page.getByText(/draft saved\./i)).toBeVisible()
    entryId = new URL(page.url()).pathname.split("/").pop() ?? ""
  } finally {
    const jsonHeaders = { ...headers, "Content-Type": "application/json" }
    if (entryId) {
      await request.delete(`${origin}/wa-api/entries/${entryId}`, { headers: jsonHeaders })
      await request.delete(`${origin}/wa-api/entries/${entryId}?permanent=1`, {
        headers: jsonHeaders,
      })
    }
    if (groupKey) {
      await request.delete(`${origin}/wa-api/plugins/custom-fields/field-groups/${groupKey}`, {
        headers: jsonHeaders,
      })
    }
  }
})

// Advanced location rules combine with the quick post type; a draft post does not show a group
// whose location requires the published status.
test("hides a field group by an advanced location rule", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  let groupKey = ""
  try {
    await page.goto("/wa-admin/custom-fields/field-groups/new")
    await page.locator('input[name="title"]').fill("Published only")
    await page.locator('select[name="post_type"]').selectOption("posts")
    await page.getByRole("button", { name: "+ Add Field" }).click()
    const row = page.locator("[data-field-row]").first()
    await row.locator("[data-field-label]").fill("Published note")
    await row.locator("[data-field-name]").fill("published_note")
    await page.locator("[data-location-editor] summary").click()
    await page.locator("[data-add-location-group]").click()
    const group = page.locator("[data-location-group]").last()
    await group.locator("[data-location-param]").selectOption("postStatus")
    await group.locator("[data-location-operator]").selectOption("==")
    await group.locator("[data-location-value]").fill("published")
    await page.getByRole("button", { name: "Save Changes" }).click()
    await page.waitForURL(/\/custom-fields\/field-groups\/group_[0-9a-f]+/)
    groupKey = new URL(page.url()).pathname.split("/").pop() ?? ""

    const saved = await request.get(
      `${origin}/wa-api/plugins/custom-fields/field-groups/${groupKey}`,
      { headers },
    )
    const fieldsGroup = (await saved.json()).data as {
      location: { param: string; value: string }[][]
    }
    expect(fieldsGroup.location[0]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ param: "postType", value: "posts" }),
        expect.objectContaining({ param: "postStatus", value: "published" }),
      ]),
    )

    await page.goto("/wa-admin/posts/new")
    await page.getByLabel("Add title").fill("Draft location")
    await expect(page.locator('[data-entry-field="published_note"]')).toHaveCount(0)
    await expect(page.locator("[data-field-group]", { hasText: "Published only" })).toHaveCount(0)
  } finally {
    if (groupKey) {
      await request.delete(`${origin}/wa-api/plugins/custom-fields/field-groups/${groupKey}`, {
        headers: { ...headers, "Content-Type": "application/json" },
      })
    }
  }
})
