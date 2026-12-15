import { expect, test } from "./admin-session.ts"

// Template (T) and deployed (D) components in the site editor (docs/21 §10.4): the Components tab
// lists both with badges, D overrides a template component with the same name, an inserted template
// component renders on the public site, and its island asset is served from /_wa/c/.
const TEMPLATE_DOCUMENT = {
  version: 1,
  props: [{ name: "title", type: "string", required: false, default: "Template card" }],
  bindings: [{ prop: "title", local: "title", default: "Template card" }],
  slots: ["default"],
  assets: [{ kind: "island", name: "site/TestIsland", specifier: "./TestIsland.svelte" }],
  body: [
    {
      t: "el",
      tag: "section",
      attrs: [{ n: "class", v: { t: "lit", v: "template-card" } }],
      children: [
        {
          t: "el",
          tag: "h2",
          attrs: [],
          children: [{ t: "expr", e: { t: "var", name: "title" } }],
        },
        { t: "slot", name: "default", fallback: [] },
      ],
    },
  ],
}

test("shows T and D component badges, inserts them and applies D > T", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }

  const template = await request.post("/wa-api/components", {
    headers,
    data: {
      name: "site/TestTemplateCard",
      document: TEMPLATE_DOCUMENT,
      assets: [
        {
          path: "islands/site-TestIsland.js",
          content: "globalThis.__waTestIsland = true\n",
          contentType: "text/javascript; charset=utf-8",
        },
      ],
    },
  })
  expect(template.status(), await template.text()).toBe(201)
  const templateBody = (await template.json()).data as { component: { hash: string } }
  const hash = templateBody.component.hash

  const promo = await request.post("/wa-api/components", {
    headers,
    data: {
      name: "site/PromoCard",
      document: {
        ...TEMPLATE_DOCUMENT,
        assets: [],
        body: [{ t: "text", v: "Template promo" }],
      },
    },
  })
  expect(promo.status(), await promo.text()).toBe(201)

  await page.goto("/wa-admin/appearance/editor")
  await page.getByRole("button", { name: "Block inserter" }).click()
  await page.getByRole("tab", { name: "Components" }).click()

  const templateItem = page.getByRole("button", { name: /TestTemplateCard/ })
  await expect(page.getByRole("button", { name: /ThemeNote/ })).toContainText("D")
  await expect(templateItem).toContainText("T")
  await expect(templateItem.locator("[title]").last()).toHaveAttribute(
    "title",
    "Template component",
  )
  const promoItem = page.getByRole("button", { name: /PromoCard/ })
  await expect(promoItem).toContainText("D")
  await expect(promoItem.locator("[title]").last()).toHaveAttribute(
    "title",
    "Overridden by src/components/PromoCard.astro",
  )

  const canvas = page.frameLocator("iframe[title='Editor canvas']")
  await page.getByRole("tab", { name: "Patterns" }).click()
  const pattern = page.getByRole("button", { name: /Text section/ })
  await expect(pattern).toContainText("A")
  await expect(pattern.locator("[title]")).toHaveAttribute("title", "Composition")
  await pattern.click()
  await expect(
    canvas.locator("[data-wa-type='core/group']", { hasText: "New section" }),
  ).toBeVisible()
  await page.getByRole("tab", { name: "Components" }).click()

  await promoItem.click()
  const deployed = canvas.locator('[data-wa-component="site/PromoCard"]')
  await expect(deployed).toContainText("Promo card")
  await expect(deployed).toContainText("Deployed component")
  await expect(deployed).not.toContainText("Template promo")

  await templateItem.click()
  const rendered = canvas.locator('[data-wa-component="site/TestTemplateCard"]')
  await expect(rendered).toContainText("Template card")

  const save = page.getByRole("button", { name: "Save", exact: true })
  await save.click()
  await expect(page.getByText("Design saved.")).toBeVisible()

  await page.goto("/")
  await expect(page.locator('[data-wa-component="site/PromoCard"]')).toContainText(
    "Deployed component",
  )
  await expect(page.locator('[data-wa-component="site/TestTemplateCard"]')).toContainText(
    "Template card",
  )
  const script = page.locator(
    `script[src="/_wa/c/site/TestTemplateCard@${hash}/islands/site-TestIsland.js"]`,
  )
  await expect(script).toHaveCount(1)
  const asset = await request.get(`/_wa/c/site/TestTemplateCard@${hash}/islands/site-TestIsland.js`)
  expect(asset.status()).toBe(200)
  expect(asset.headers()["cache-control"]).toContain("immutable")
  expect(await asset.text()).toContain("__waTestIsland")

  // Remove the inserted component sections again so later specs see the sample design.
  await page.goto("/wa-admin/appearance/editor")
  const editorCanvas = page.frameLocator("iframe[title='Editor canvas']")
  for (const name of ["TestTemplateCard", "PromoCard"]) {
    await editorCanvas.locator(`[data-wa-component="site/${name}"] h2`).last().click()
    await editorCanvas.getByRole("button", { name: "Delete" }).click()
    await expect(editorCanvas.locator(`[data-wa-component="site/${name}"]`)).toHaveCount(0)
  }
  const section = editorCanvas.locator("[data-wa-type='core/group']", { hasText: "New section" })
  await section
    .locator("div")
    .first()
    .click({ position: { x: 4, y: 4 } })
  await editorCanvas.getByRole("button", { name: "Delete" }).click()
  await expect(section).toHaveCount(0)
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Design saved.")).toBeVisible()
})

test("compiles and saves a template component from the panel editor", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "node", "The compiler endpoint needs the Node runtime.")
  test.setTimeout(120_000)
  const name = `site/EditorCard${Date.now() % 100000}`
  await page.goto("/wa-admin/appearance/editor")
  await page.getByRole("button", { name: "Block inserter" }).click()
  await page.getByRole("tab", { name: "Components" }).click()
  await page.getByRole("button", { name: "New component" }).click()
  const dialog = page.getByRole("dialog", { name: "New component" })
  await expect(dialog).toBeVisible()
  await dialog.locator("input").fill(name)
  const source = dialog.locator("textarea").last()
  await source.fill(`---
interface Props {
  title?: string
}
const { title = "Editor card" } = Astro.props
---
<article class="flex flex-col gap-2 border p-4">
  <h3 class="text-xl font-bold">{title}</h3>
  <slot />
</article>`)
  await dialog.getByRole("button", { name: "Check" }).click()
  await expect(page.getByText("Template is valid.")).toBeVisible()
  await dialog.getByRole("button", { name: "Save component" }).click()
  await page.waitForLoadState("networkidle")
  await page.getByRole("button", { name: "Block inserter" }).click()
  await page.getByRole("tab", { name: "Components" }).click()
  const shortName = name.split("/")[1] ?? name
  const item = page.getByRole("button", { name: new RegExp(shortName) })
  await expect(item).toContainText("T")
  const row = page.locator("li", { has: item })
  await row.getByRole("button", { name: "Edit source" }).click()
  const editDialog = page.getByRole("dialog", { name: "Edit component" })
  await expect(editDialog).toBeVisible()
  const editSource = editDialog.locator("textarea").last()
  await expect(editSource).toHaveValue(/Editor card/)
  await editSource.fill((await editSource.inputValue()).replace("Editor card", "Edited card"))
  await editDialog.getByRole("button", { name: "Save component" }).click()
  await expect(editDialog).toBeHidden({ timeout: 10_000 })
  await page.waitForLoadState("networkidle")
  const detailResponse = await page.request.get(
    `/wa-api/components/${name.split("/")[0]}/${shortName}`,
  )
  const detail = (await detailResponse.json()).data as { version: number; source: string }
  expect(detail.version).toBe(2)
  expect(detail.source).toContain("Edited card")

  await page.getByRole("button", { name: "Block inserter" }).click()
  await page.getByRole("tab", { name: "Components" }).click()
  await page.getByRole("button", { name: new RegExp(shortName) }).click()
  const canvas = page.frameLocator("iframe[title='Editor canvas']")
  const rendered = canvas.locator(`[data-wa-component="${name}"]`)
  await expect(rendered).toContainText("Edited card")
  await rendered.locator("h3").click()
  await canvas.getByRole("button", { name: "Delete" }).click()
  await expect(rendered).toHaveCount(0)
})

test("edits a template component prop from the block settings panel", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const name = `site/SettingsCard${Date.now() % 100000}`
  const pushed = await request.post("/wa-api/components", {
    headers,
    data: {
      name,
      label: "SettingsCard",
      document: {
        version: 1,
        props: [{ name: "title", type: "string", required: false, default: "Hello card" }],
        bindings: [{ prop: "title", local: "title", default: "Hello card" }],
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

  await page.goto("/wa-admin/appearance/editor")
  await page.getByRole("button", { name: "Block inserter" }).click()
  await page.getByRole("tab", { name: "Components" }).click()
  await page.getByRole("button", { name: /SettingsCard/ }).click()
  const canvas = page.frameLocator("iframe[title='Editor canvas']")
  const heading = canvas.locator(`[data-wa-component="${name}"] h2`)
  await expect(heading).toHaveText("Hello card")
  await heading.click()
  await page
    .getByRole("toolbar", { name: "Editor toolbar" })
    .getByRole("button", { name: "Settings" })
    .click()
  const panel = page.locator('aside[aria-label="Block settings"]')
  await expect(panel).toBeVisible()
  await panel.getByLabel("title").fill("Edited card")
  await expect(heading).toHaveText("Edited card")
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Design saved.")).toBeVisible()
  await page.goto("/")
  await expect(page.locator(`[data-wa-component="${name}"] h2`)).toHaveText("Edited card")

  await page.goto("/wa-admin/appearance/editor")
  const editorCanvas = page.frameLocator("iframe[title='Editor canvas']")
  await editorCanvas.locator(`[data-wa-component="${name}"] h2`).click()
  await editorCanvas.getByRole("button", { name: "Delete" }).click()
  await expect(editorCanvas.locator(`[data-wa-component="${name}"]`)).toHaveCount(0)
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Design saved.")).toBeVisible()
})
