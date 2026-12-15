import { expect, test } from "./admin-session.ts"

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
)

// Appearance → Identity (site editor reference SE02): site title, tagline, logo and icon save
// into site options and update the public site through the Design shell.
test("edits the site identity with a logo from the media library", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const stamp = Date.now()
  const logoName = `identity-logo-${stamp}`
  const newTitle = `Identity bakery ${stamp}`
  const newTagline = `Fresh bakes ${stamp}`

  const originalResponse = await page.request.get(
    "/wa-api/options?keys=site:blogname,site:blogdescription,site:logo,site:site_icon",
    { headers },
  )
  const original = (await originalResponse.json()).data as Record<string, string>

  await page.goto("/wa-admin/media")
  await page
    .getByLabel("Select Files")
    .setInputFiles({ name: `${logoName}.png`, mimeType: "image/png", buffer: PIXEL })
  await page.getByRole("button", { name: "Upload", exact: true }).click()
  await expect(page.getByText("1 file uploaded.")).toBeVisible()

  try {
    await page.goto("/wa-admin/appearance/identity")
    await expect(page.locator("[data-design-sidebar]")).toBeVisible()
    await expect(page.getByRole("heading", { name: "Identity", level: 2 })).toBeVisible()
    await expect(page.getByRole("link", { name: "Identity", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    )

    await page.locator('input[name="blogname"]').fill(newTitle)
    await page.locator('input[name="blogdescription"]').fill(newTagline)
    await page.getByRole("button", { name: "Choose logo" }).click()
    const dialog = page.getByRole("dialog", { name: "Choose image" })
    await expect(dialog).toBeVisible()
    await dialog.getByRole("searchbox", { name: "Search media" }).fill(logoName)
    await expect(dialog.getByRole("link", { name: "Upload files" })).toHaveAttribute(
      "href",
      /\/wa-admin\/media\/new\?return=%2Fwa-admin%2Fappearance%2Fidentity/,
    )
    await dialog.getByRole("button", { name: new RegExp(logoName) }).click()
    await expect(dialog).toBeHidden()
    await expect(page.locator('[data-media-row="logo"] img')).toBeVisible()

    await expect
      .poll(
        async () => {
          const response = await page.request.get(
            "/wa-api/options?keys=site:blogname,site:blogdescription,site:logo",
            { headers },
          )
          return (await response.json()).data as Record<string, string>
        },
        { timeout: 10_000 },
      )
      .toMatchObject({ "site:blogname": newTitle, "site:blogdescription": newTagline })
    const storedResponse = await page.request.get(
      "/wa-api/options?keys=site:blogname,site:blogdescription,site:logo",
      { headers },
    )
    const stored = (await storedResponse.json()).data as Record<string, string>
    expect(stored["site:logo"]).toContain("/wa-media/")
    await expect(page.locator("[data-identity-status]")).toHaveAttribute("data-state", "saved")
    await expect(page.locator('input[name="blogname"]')).toHaveValue(newTitle)

    await page.goto("/")
    await expect(page.getByRole("heading", { level: 1, name: newTitle })).toBeVisible()
    await expect(page.locator("[data-site-logo]")).toHaveAttribute("src", /\/wa-media\//)
  } finally {
    await page.goto("/wa-admin/appearance/identity")
    await page.locator('input[name="blogname"]').fill(original["site:blogname"] ?? "WordAstro")
    await page.locator('input[name="blogdescription"]').fill(original["site:blogdescription"] ?? "")
    await page.locator('[data-identity-input="logo"]').evaluate((node) => {
      ;(node as HTMLInputElement).value = ""
    })
    await page.locator('[data-identity-input="site_icon"]').evaluate((node) => {
      ;(node as HTMLInputElement).value = ""
    })
    await page
      .locator("[data-identity-form]")
      .evaluate((form) => form.dispatchEvent(new Event("input", { bubbles: true })))
    await expect
      .poll(
        async () => {
          const response = await page.request.get(
            "/wa-api/options?keys=site:blogname,site:blogdescription,site:logo,site:site_icon",
            { headers },
          )
          return (await response.json()).data as Record<string, string>
        },
        { timeout: 10_000 },
      )
      .toMatchObject({
        "site:blogname": original["site:blogname"] ?? "WordAstro",
        "site:blogdescription": original["site:blogdescription"] ?? "",
      })
    await page.goto("/wa-admin/media?mode=list")
    const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: logoName }) })
    await row.getByRole("button", { name: "Delete Permanently" }).click()
    await expect(page.getByText("1 media file permanently deleted.")).toBeVisible()
  }
})
