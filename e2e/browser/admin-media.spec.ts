import { expect, test } from "./admin-session.ts"

// Media library end to end: upload a PNG from the library, edit its alt text on the detail
// screen, fetch the public file, then delete it permanently from the list view.
// The admin session comes from admin.setup.ts.
// A valid 1x1 PNG.
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
)

test("uploads, edits, serves and deletes a media file", async ({ page, request }) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))
  const title = `wombat-${Date.now()}`

  await page.goto("/wa-admin")

  // Upload from the library's drop zone form.
  await page.goto("/wa-admin/media")
  await expect(page.getByRole("heading", { name: "Media Library", level: 1 })).toBeVisible()
  await page
    .getByLabel("Select Files")
    .setInputFiles({ name: `${title}.png`, mimeType: "image/png", buffer: PIXEL })
  await page.getByRole("button", { name: "Upload", exact: true }).click()
  await expect(page.getByText("1 file uploaded.")).toBeVisible()

  // The grid shows it; open the detail screen.
  const grid = page.getByRole("list", { name: "Media items" })
  await grid.getByRole("link", { name: title, exact: true }).click()
  await expect(page.getByRole("heading", { name: "Attachment details" })).toBeVisible()
  await expect(page.getByText("1 by 1 pixels")).toBeVisible()
  await page.getByLabel("Alternative Text").fill("A wombat at night")
  await page.getByRole("button", { name: "Update" }).click()
  await expect(page.getByText("Media file updated.")).toBeVisible()
  await expect(page.getByLabel("Alternative Text")).toHaveValue("A wombat at night")

  // The public URL serves the image.
  const url = await page.getByLabel("File URL").inputValue()
  const file = await request.get(url)
  expect(file.status()).toBe(200)
  expect(file.headers()["content-type"]).toBe("image/png")
  expect(file.headers()["x-content-type-options"]).toBe("nosniff")

  // List view, then Delete Permanently from the row.
  await page.goto("/wa-admin/media")
  await page.getByRole("link", { name: "List view" }).click()
  await expect(page).toHaveURL(/mode=list/)
  const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: title }) })
  await row.getByRole("button", { name: "Delete Permanently" }).click()
  await expect(page.getByText("1 media file permanently deleted.")).toBeVisible()
  await expect(page.getByRole("link", { name: title, exact: true })).toHaveCount(0)
  expect((await request.get(url)).status()).toBe(404)

  expect(errors).toEqual([])
})

test("opens the AI image generation screen and reports a missing provider", async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto("/wa-admin/media")
  await page.getByRole("link", { name: "Generate with AI" }).click()
  await expect(page.getByRole("heading", { name: "Generate with AI" })).toBeVisible()
  await page.locator('textarea[name="prompt"]').fill("A red bicycle")
  await page.locator('select[name="aspect_ratio"]').selectOption("16:9")
  await page.getByRole("button", { name: "Generate Image" }).click()
  await expect(page.locator("[data-image-generate-error]")).toContainText(
    "No AI provider configured.",
  )
})

test("imports media from a public URL form and rejects local addresses", async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto("/wa-admin/media/new")
  await expect(page.getByRole("heading", { name: "Import from URL" })).toBeVisible()
  await page.locator('input[name="url"]').fill("http://127.0.0.1/private.png")
  await page
    .locator("[data-import-url-form]")
    .getByRole("button", { name: "Import from URL" })
    .click()
  await expect(page.getByRole("alert")).toContainText("Use a public http or https URL.")
})
