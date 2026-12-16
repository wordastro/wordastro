import { expect, test } from "./admin-session.ts"

// Site editor (Appearance > Editor): the home design is edited in place on the canvas,
// an image is replaced from the media library, and the saved design shows on the site.
// The admin session comes from admin.setup.ts.
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
)

test("edits the home design inline, replaces an image and saves it to the site", async ({
  page,
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const image = `griddle-${Date.now()}`
  const title = `Burrow Breakfast ${Date.now()}`
  await page.goto("/wa-admin/media")
  await page
    .getByLabel("Select Files")
    .setInputFiles({ name: `${image}.png`, mimeType: "image/png", buffer: PIXEL })
  await page.getByRole("button", { name: "Upload", exact: true }).click()
  await expect(page.getByText("1 file uploaded.")).toBeVisible()

  await page.goto("/wa-admin/appearance/editor")
  const save = page.getByRole("button", { name: "Save", exact: true })
  await expect(save).toBeDisabled()
  const canvas = page.frameLocator("iframe[title='Editor canvas']")

  // Clicking the heading turns it into an inline text field.
  await canvas.locator("[data-wa-type='core/heading'] h1").first().click()
  const text = canvas.getByRole("textbox", { name: "Text" })
  await expect(text).toBeFocused()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type(title)
  await expect(text).toHaveText(title)
  await expect(save).toBeEnabled()

  // An image gets the image toolbar; Replace > Open Media Library picks the upload.
  await canvas.locator("[data-wa-type='core/image'] img").first().click()
  const tools = canvas.getByRole("toolbar", { name: "Block tools" })
  await tools.getByRole("button", { name: "Replace" }).click()
  await canvas.getByRole("menuitem", { name: "Open Media Library" }).click()
  await canvas
    .getByRole("dialog", { name: "Media Library" })
    .getByRole("button", { name: `Insert ${image}` })
    .click()
  const picked = canvas.locator(`[data-wa-type='core/image'] img[src*='${image}']`)
  await expect(picked).toHaveCount(1)
  const src = await picked.getAttribute("src")

  // Edit with AI opens the image editor; without a provider it reports the missing setup.
  await picked.click()
  await tools.getByRole("button", { name: "Edit with AI" }).click()
  const editor = page.getByRole("dialog", { name: "AI Image Editor" })
  await expect(editor).toBeVisible()
  await editor
    .getByRole("textbox", { name: "Describe what you want to add, remove, or replace…" })
    .fill("Make it brighter")
  await editor.getByRole("button", { name: "Send" }).click()
  await expect(editor.getByRole("status")).toContainText("No AI provider configured.")
  await editor.getByRole("button", { name: "Close" }).click()
  await expect(editor).toHaveCount(0)

  await save.click()
  await expect(page.getByText("Design saved.")).toBeVisible()
  await expect(save).toBeDisabled()

  await page.goto("/")
  await expect(page.getByRole("heading", { name: title })).toBeVisible()
  await expect(page.locator(`[data-wa-design] img[src='${src}']`)).toHaveCount(1)
  expect(errors).toEqual([])
})

test("previews the canvas at desktop, tablet and mobile widths", async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/wa-admin/appearance/editor")
  const frame = page.locator("iframe[title='Editor canvas']")
  const canvas = page.frameLocator("iframe[title='Editor canvas']")
  const desktop = canvas.locator('[data-wa-nav="desktop"]')
  const mobile = canvas.locator('[data-wa-nav="mobile"]')
  await expect(desktop).toBeVisible()
  await expect(mobile).toBeHidden()

  await page.getByRole("button", { name: "Preview" }).click()
  await page.getByRole("menuitemcheckbox", { name: "Mobile" }).click()
  await expect(frame).toHaveCSS("width", "390px")
  await expect(mobile).toBeVisible()
  await expect(desktop).toBeHidden()

  await page.getByRole("button", { name: "Preview" }).click()
  await page.getByRole("menuitemcheckbox", { name: "Tablet" }).click()
  await expect(frame).toHaveCSS("width", "768px")
  await expect(desktop).toBeVisible()
  await expect(mobile).toBeHidden()

  await page.getByRole("button", { name: "Preview" }).click()
  await page.getByRole("menuitemcheckbox", { name: "Desktop" }).click()
  await expect(desktop).toBeVisible()
  await expect(mobile).toBeHidden()
})

test("applies a palette from the assistant chat and auto-scrolls new messages", async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 760 })
  await page.goto("/wa-admin/appearance/editor")
  const canvas = page.frameLocator("iframe[title='Editor canvas']")
  const heading = canvas
    .locator("[data-wa-type='core/heading'] h2", { hasText: "Services" })
    .first()
  await heading.waitFor({ timeout: 15_000 })
  await heading.click()

  await page.getByRole("button", { name: "AI assistant" }).click()
  const panel = page.locator('aside[aria-label="AI assistant"]')
  await expect(panel).toBeVisible()
  await panel.getByRole("button", { name: "Customize colors" }).click()
  const picker = panel.locator("[data-palette-picker]")
  await expect(picker).toBeVisible()
  await expect(panel.getByText(/Current cover accent: #e8865e\./)).toBeVisible()
  await expect(picker.getByRole("button", { name: "Selected Services" })).toHaveAttribute(
    "aria-pressed",
    "true",
  )
  await expect(picker.getByText("#38261f")).toBeVisible()

  const scroll = await panel.locator("[data-ai-scroll]").evaluate((element) => ({
    top: element.scrollTop,
    gap: element.scrollHeight - element.clientHeight - element.scrollTop,
  }))
  expect(scroll.top).toBeGreaterThan(0)
  expect(scroll.gap).toBeLessThanOrEqual(2)

  await picker.getByRole("button", { name: "Apply palette" }).click()
  await expect(
    panel.getByText("Applied palette “Ridge Accent” to the selected Services: text color #38261f."),
  ).toBeVisible()
  await expect(heading).toHaveClass(/text-\[#38261f\]/)
  await expect(heading).toHaveCSS("color", "rgb(56, 38, 31)")
})

test("applies a custom color and adds a section before the selected section", async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 760 })
  await page.goto("/wa-admin/appearance/editor")
  const canvas = page.frameLocator("iframe[title='Editor canvas']")
  const heading = canvas
    .locator("[data-wa-type='core/heading'] h2", { hasText: "Services" })
    .first()
  await heading.waitFor({ timeout: 15_000 })
  await heading.click()

  await page.getByRole("button", { name: "AI assistant" }).click()
  const panel = page.locator('aside[aria-label="AI assistant"]')
  await expect(panel).toBeVisible()
  await panel.getByRole("button", { name: "Customize colors" }).click()
  const custom = panel.locator("[data-custom-color]")
  await expect(custom).toBeVisible()
  await custom.getByLabel("Hex color").fill("#1177aa")
  await custom.getByRole("button", { name: "Apply color" }).click()
  await expect(
    panel.getByText("Changed the selected Services text color to #1177aa."),
  ).toBeVisible()
  await expect(heading).toHaveClass(/text-\[#1177aa\]/)
  await expect(heading).toHaveCSS("color", "rgb(17, 119, 170)")

  await panel.getByRole("button", { name: "Add new section" }).click()
  const picker = panel.locator("[data-section-picker]")
  await expect(picker).toBeVisible()
  await expect(picker.getByRole("button", { name: "Before Services" })).toBeVisible()
  await expect(picker.getByRole("button", { name: "After Services" })).toBeVisible()
  await picker.getByRole("button", { name: "Before Services" }).click()
  await expect(picker.getByText("Will add before the Services section.")).toBeVisible()
  await picker.getByRole("button", { name: "Add section" }).click()
  await expect(
    panel.getByText("Added a new Text section before the Services section."),
  ).toBeVisible()
  await expect(canvas.locator("[data-wa-design] > [data-wa-block]")).toHaveCount(3)
  await expect(
    canvas.locator("[data-wa-type='core/group']", { hasText: "New section" }),
  ).toBeVisible()

  const replies = await panel.locator("p.whitespace-pre-wrap").count()
  await panel.getByRole("button", { name: "What else can you do?" }).click()
  await expect(panel.locator("p.whitespace-pre-wrap")).toHaveCount(replies + 1)
  await expect(panel.getByText(/Here is what this editor can do:/)).toBeVisible()
})

test("links the Site Editor toolbar Styles button to the Styles screen", async ({ page }) => {
  await page.goto("/wa-admin/appearance/editor")
  const link = page
    .getByRole("toolbar", { name: "Editor toolbar" })
    .getByRole("link", { name: "Styles", exact: true })
  await expect(link).toHaveAttribute("href", "/wa-admin/appearance/styles")
})

test("renders the fallback home design on the canvas when no template is stored", async ({
  page,
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const template = await page.goto("/wa-admin/appearance/templates/front-page")
  if (template?.status() === 200) {
    const remove = page.getByRole("button", { name: "Delete template" })
    if (await remove.count()) {
      await remove.click()
      await page.waitForURL(/\/wa-admin\/appearance\/templates(\?reset=1)?$/)
    }
  }

  const canvas = await page.goto("/wa-admin/appearance/editor/canvas")
  expect(canvas?.status()).toBe(200)
  const cover = page.locator('[data-wa-block="home-cover"][data-wa-type="core/cover"]')
  await expect(cover).toBeVisible({ timeout: 15_000 })
  await expect(cover.locator("h1")).toHaveText("Ridgeline Breakfast")
  await expect(page.locator('[data-wa-block="home-services"]')).toBeVisible()
  await expect(
    page.locator('[data-wa-block="home-services"]').getByRole("heading", { name: "Services" }),
  ).toBeVisible()
  expect(errors).toEqual([])
})
