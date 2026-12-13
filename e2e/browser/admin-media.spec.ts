import { expect, test } from "@playwright/test"

// Media library end to end: upload a PNG from the library, edit its alt text on the detail
// screen, fetch the public file, then delete it permanently from the list view.
// The first admin may already exist (another spec ran first); signing up is then a no-op.
const EMAIL = "first@example.com"
const PASSWORD = "correct-horse-battery"
// A valid 1x1 PNG.
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
)

test("uploads, edits, serves and deletes a media file", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))
  const title = `wombat-${Date.now()}`

  await request.post("/wa-api/auth/sign-up/email", {
    headers: { "X-WA-Request": "1", Origin: origin },
    data: { email: EMAIL, password: PASSWORD, name: "First User" },
  })
  await page.goto("/wa-admin/login")
  await page.getByLabel("Email Address").fill(EMAIL)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Log In" }).click()
  await expect(page).toHaveURL(/\/wa-admin$/)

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
