import { expect, test } from "./admin-session.ts"

// Synced section page overrides (docs/21 §5): an `@overridable` component prop can be changed for
// one page from the block settings panel without changing the synced pattern source.
test("overrides an overridable component prop inside a synced section", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const jsonHeaders = { ...headers, "Content-Type": "application/json" }
  const stamp = Date.now() % 100000
  const name = `site/OverrideCard${stamp}`
  const pushed = await request.post("/wa-api/components", {
    headers,
    data: {
      name,
      label: "OverrideCard",
      document: {
        version: 1,
        props: [
          {
            name: "title",
            type: "string",
            required: false,
            default: "Default title",
            overridable: true,
          },
        ],
        bindings: [{ prop: "title", local: "title", default: "Default title" }],
        slots: [],
        assets: [],
        body: [
          {
            t: "el",
            tag: "h2",
            attrs: [],
            children: [{ t: "expr", e: { t: "var", name: "title" } }],
          },
        ],
      },
    },
  })
  expect(pushed.status(), await pushed.text()).toBe(201)
  const pattern = await request.post("/wa-api/patterns", {
    headers,
    data: {
      title: `Override section ${stamp}`,
      synced: true,
      content: [{ _type: name, _key: "ov-comp", _version: 1, attrs: { title: "Default title" } }],
    },
  })
  expect(pattern.status(), await pattern.text()).toBe(201)
  const patternId = (await pattern.json()).data.id as string
  try {
    await page.goto("/wa-admin/appearance/editor")
    await page.getByRole("button", { name: "Block inserter" }).click()
    await page.getByRole("tab", { name: "Patterns" }).click()
    await page.getByRole("button", { name: new RegExp(`Override section ${stamp}`) }).click()
    const canvas = page.frameLocator("iframe[title='Editor canvas']")
    const heading = canvas.locator(`[data-wa-component="${name}"] h2`)
    await expect(heading).toHaveText("Default title")
    await heading.click()
    await page
      .getByRole("toolbar", { name: "Editor toolbar" })
      .getByRole("button", { name: "Settings" })
      .click()
    const panel = page.locator('aside[aria-label="Block settings"]')
    await expect(panel.getByText("Overrides for this page")).toBeVisible()
    const field = panel.getByLabel("title")
    await field.fill("Page override")
    await expect(heading).toHaveText("Page override")
    await canvas.getByRole("button", { name: "Reset overrides" }).click()
    await expect(heading).toHaveText("Default title")
    await field.fill("Page override")
    await expect(heading).toHaveText("Page override")

    await page.getByRole("button", { name: "Save", exact: true }).click()
    await expect(page.getByText("Design saved.")).toBeVisible()
    await page.goto("/")
    await expect(page.locator(`[data-wa-ref="${patternId}"] h2`)).toHaveText("Page override")

    await page.goto("/wa-admin/appearance/editor")
    const editorCanvas = page.frameLocator("iframe[title='Editor canvas']")
    await editorCanvas.locator(`[data-wa-ref="${patternId}"] h2`).click()
    await editorCanvas.getByRole("button", { name: "Delete" }).click()
    await expect(editorCanvas.locator(`[data-wa-ref="${patternId}"]`)).toHaveCount(0)
    await page.getByRole("button", { name: "Save", exact: true }).click()
    await expect(page.getByText("Design saved.")).toBeVisible()
  } finally {
    await request.delete(`/wa-api/patterns/${patternId}`, { headers: jsonHeaders })
  }
})
