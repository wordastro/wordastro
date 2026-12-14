import { expect, test } from "./admin-session.ts"

// Synced sections (docs/21 §5): a section is saved as a synced pattern and replaced by a core/ref;
// updating the pattern source updates the public page; Detach copies the blocks back into the page.
test("creates a synced section, updates its source and detaches it", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }

  await page.goto("/wa-admin/appearance/editor")
  await page.getByRole("button", { name: "Block inserter" }).click()
  await page.getByRole("tab", { name: "Patterns" }).click()
  await page.getByRole("button", { name: /Text section/ }).click()
  const canvas = page.frameLocator("iframe[title='Editor canvas']")
  const section = canvas.locator("[data-wa-type='core/group']", { hasText: "New section" })
  await expect(section).toBeVisible()

  await canvas
    .locator("[data-wa-design]")
    .evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await canvas.getByRole("button", { name: "Create synced section" }).click()
  const ref = canvas.locator("[data-wa-ref]")
  await expect(ref).toBeVisible()
  await expect(ref.getByRole("heading", { name: "New section" })).toBeVisible()

  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Design saved.")).toBeVisible()

  const list = await request.get("/wa-api/patterns", { headers })
  expect(list.status()).toBe(200)
  const patterns = (await list.json()).data as {
    id: string
    title: string
    synced: boolean
    content: unknown[]
  }[]
  const created = patterns.find(
    (pattern) => pattern.synced && pattern.title.includes("New section"),
  )
  expect(created).toBeTruthy()
  if (!created) return

  await page.goto("/")
  await expect(
    page.locator("[data-wa-ref]").getByRole("heading", { name: "New section" }),
  ).toBeVisible()

  // Changing the pattern source updates the page without saving the design again.
  const renamed = JSON.parse(JSON.stringify(created.content)) as unknown[]
  const visit = (nodes: unknown[]): void => {
    for (const raw of nodes) {
      const node = raw as {
        attrs?: { text?: { spans?: { text?: string }[] } }
        children?: unknown[]
      }
      if (node.attrs?.text?.spans?.[0]) node.attrs.text.spans[0].text = "Synced source update"
      if (node.children) visit(node.children)
    }
  }
  visit(renamed)
  const patched = await request.patch(`/wa-api/patterns/${created.id}`, {
    headers,
    data: { content: renamed },
  })
  expect(patched.status(), await patched.text()).toBe(200)
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Synced source update" })).toBeVisible()

  // Detach copies the blocks back into the page so the section can be removed independently.
  await page.goto("/wa-admin/appearance/editor")
  const editorCanvas = page.frameLocator("iframe[title='Editor canvas']")
  await editorCanvas.getByRole("heading", { name: "Synced source update" }).click()
  const detach = editorCanvas.getByRole("button", { name: "Detach synced section" })
  await expect(detach).toBeVisible()
  await detach.click()
  await expect(editorCanvas.locator("[data-wa-ref]")).toHaveCount(0)
  await expect(
    editorCanvas.locator("[data-wa-type='core/group']", { hasText: "Synced source update" }),
  ).toBeVisible()
  await editorCanvas.getByRole("button", { name: "Delete" }).click()
  await expect(
    editorCanvas.locator("[data-wa-type='core/group']", { hasText: "Synced source update" }),
  ).toHaveCount(0)
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Design saved.")).toBeVisible()

  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Synced source update" })).toHaveCount(0)
  const removed = await request.delete(`/wa-api/patterns/${created.id}`, {
    headers: { ...headers, "Content-Type": "application/json" },
  })
  expect(removed.status()).toBe(200)
})
