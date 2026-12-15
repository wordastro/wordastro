import { expect, test } from "./admin-session.ts"

// Custom fields in the entry Post tab (docs/21 §9): collection fields render typed widgets,
// save into `entries.data` and come back when the entry is reopened.
test("edits custom fields in the entry Post tab and saves typed data", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const stamp = Date.now()
  const slug = `dishes_${stamp}`
  const collection = await request.post("/wa-api/collections", {
    headers,
    data: {
      slug,
      label: "Dishes",
      labelSingular: "Dish",
      fields: [
        { slug: "price", label: "Price", type: "number", required: true },
        { slug: "spicy", label: "Spicy", type: "boolean" },
        {
          slug: "size",
          label: "Size",
          type: "select",
          validation: { options: ["small", "large"] },
        },
        { slug: "notes", label: "Notes", type: "textarea", instructions: "Served hot" },
      ],
    },
  })
  expect(collection.status(), await collection.text()).toBe(201)

  const created = await request.post("/wa-api/entries", {
    headers,
    data: {
      collection: slug,
      title: "Test dish",
      slug: `dish-${stamp}`,
      contentFormat: "markdown",
      content: 'Price: :field{name="price"}\n',
      data: { price: 0 },
    },
  })
  expect(created.status(), await created.text()).toBe(201)
  const entry = (await created.json()).data as { id: string }

  await page.goto(`/wa-admin/c/${slug}/${entry.id}?editor=markdown`)
  const panel = page.locator("[data-entry-fields]")
  await expect(panel).toBeVisible()
  await expect(panel.getByText("Served hot")).toBeVisible()
  await panel.locator("#field-price").fill("12")
  await panel.locator("#field-spicy").check()
  await panel.locator("#field-size").selectOption("large")
  await panel.locator("#field-notes").fill("Hot and fresh")
  await page.getByRole("button", { name: "Save draft" }).click()
  await expect(page.getByText(/draft saved\./i)).toBeVisible()

  const read = await request.get(`/wa-api/entries/${entry.id}`, { headers })
  const saved = (await read.json()).data as { data: Record<string, unknown>; content: string }
  expect(saved.data).toMatchObject({
    price: 12,
    spicy: true,
    size: "large",
    notes: "Hot and fresh",
  })
  expect(saved.content).toContain(':field{name="price"}')

  await page.reload()
  await expect(page.locator("#field-price")).toHaveValue("12")
  await expect(page.locator("#field-spicy")).toBeChecked()
  await expect(page.locator("#field-size")).toHaveValue("large")
  await expect(page.locator("#field-notes")).toHaveValue("Hot and fresh")
  await page
    .getByRole("toolbar", { name: "Formatting toolbar" })
    .getByRole("button", { name: "Preview" })
    .click()
  await expect(page.getByRole("region", { name: "Content" })).toContainText("Price: 12")

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  await page
    .getByRole("toolbar", { name: "Editor toolbar" })
    .getByRole("button", { name: "Copy as Markdown" })
    .click()
  await expect(page.getByText("Markdown copied.")).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('title: "Test dish"')
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toContain('title: "Test dish"')
  expect(copied).toContain("price: 12")
  expect(copied).toContain('Price: :field{name="price"}')
  const download = page.getByRole("link", { name: "Download Markdown" })
  await expect(download).toHaveAttribute("href", `/wa-api/entries/${entry.id}/markdown`)
  const exported = await page.request.get(`/wa-api/entries/${entry.id}/markdown`)
  const exportedText = await exported.text()
  expect(exportedText).toContain('title: "Test dish"')
  expect(exportedText).toContain("spicy: true")
  expect(exportedText).toContain('Price: :field{name="price"}')

  // Code view shows frontmatter + body and maps edits back to the title and field inputs.
  const engine = page.getByRole("group", { name: "Editor mode" })
  await engine.getByRole("button", { name: "Code" }).click()
  const source = page.getByRole("textbox", { name: "Document source" })
  await expect(source).toHaveValue(/title: "Test dish"/)
  await expect(source).toHaveValue(/price: 12/)
  await expect(source).toHaveValue(/spicy: true/)
  await source.fill(
    `---\ntitle: "Edited via code"\nprice: 21\nspicy: false\nsize: "large"\nnotes: "Updated"\n---\n\n# From code\n`,
  )
  await engine.getByRole("button", { name: "Write" }).click()
  await expect(page.getByLabel("Add title")).toHaveValue("Edited via code")
  await expect(page.locator("#field-price")).toHaveValue("21")
  await expect(page.locator("#field-spicy")).not.toBeChecked()
  await page.getByRole("button", { name: "Save draft" }).click()
  await expect(page.getByText(/draft saved\./i)).toBeVisible()
  const reread = await request.get(`/wa-api/entries/${entry.id}`, { headers })
  const resaved = (await reread.json()).data as {
    title: string
    content: string
    data: Record<string, unknown>
  }
  expect(resaved.title).toBe("Edited via code")
  expect(resaved.content.trim()).toBe("# From code")
  expect(resaved.data).toMatchObject({ price: 21, spicy: false, notes: "Updated" })

  const jsonHeaders = { ...headers, "Content-Type": "application/json" }
  await request.delete(`/wa-api/entries/${entry.id}`, { headers: jsonHeaders })
  await request.delete(`/wa-api/entries/${entry.id}?permanent=1`, { headers: jsonHeaders })
  await request.delete(`/wa-api/collections/${slug}`, { headers: jsonHeaders })
})
