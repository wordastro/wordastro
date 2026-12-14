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
