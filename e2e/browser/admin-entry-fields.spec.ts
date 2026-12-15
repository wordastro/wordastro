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

  await page.goto(`/wa-admin/c/${slug}/${entry.id}`)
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

  const jsonHeaders = { ...headers, "Content-Type": "application/json" }
  await request.delete(`/wa-api/entries/${entry.id}`, { headers: jsonHeaders })
  await request.delete(`/wa-api/entries/${entry.id}?permanent=1`, { headers: jsonHeaders })
  await request.delete(`/wa-api/collections/${slug}`, { headers: jsonHeaders })
})
