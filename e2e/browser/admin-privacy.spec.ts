import { readFile } from "node:fs/promises"
import { expect, test } from "./admin-session.ts"

// Tools > Export / Erase Personal Data: requests for a test user, added without the
// confirmation email so they start Confirmed, then downloaded and erased. The admin session comes from admin.setup.ts.
const USER = { username: "privacy.e2e", email: "privacy.e2e@example.com" }

test("exports and erases personal data", async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))

  await page.goto("/wa-admin")

  const created = await page.request.post("/wa-api/users", {
    headers: { "X-WA-Request": "1", Origin: origin },
    data: { ...USER, password: "Long-pass-2026!x", role: "subscriber" },
  })
  expect([201, 409]).toContain(created.status())

  const addRequest = async (path: string) => {
    await page.goto(path)
    await page.getByLabel("Username or email address").fill(USER.username)
    // The test path: without the email the request starts Confirmed.
    await page.getByLabel("Send personal data request confirmation email.").uncheck()
    await page.getByRole("button", { name: "Send Request" }).click()
    await expect(page.getByRole("status")).toContainText("Request added successfully.")
    const row = page.locator("[data-row-id]").filter({ hasText: USER.email }).first()
    await expect(row).toContainText("Confirmed")
    return row
  }

  const exportRow = await addRequest("/wa-admin/tools/export-personal-data")
  const downloading = page.waitForEvent("download")
  await exportRow.getByRole("button", { name: "Download personal data" }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/\.html$/)
  const path = testInfo.outputPath("personal-data.html")
  await download.saveAs(path)
  const html = await readFile(path, "utf8")
  expect(html).toContain(USER.email)
  expect(html).toContain('id="wa-personal-data"')
  await page.goto("/wa-admin/tools/export-personal-data")
  await expect(page.locator("[data-row-id]").filter({ hasText: USER.email }).first()).toContainText(
    "Completed",
  )

  const eraseRow = await addRequest("/wa-admin/tools/erase-personal-data")
  await eraseRow.getByRole("button", { name: "Erase personal data" }).click()
  await expect(page.getByRole("status")).toContainText("Personal data erased")
  await expect(page.locator("[data-row-id]").filter({ hasText: USER.email }).first()).toContainText(
    "Completed",
  )

  // Removing the export request deletes its file from the storage too.
  await page.goto("/wa-admin/tools/export-personal-data")
  const done = page.locator("[data-row-id]").filter({ hasText: USER.email }).first()
  await done.getByRole("button", { name: "Remove request" }).click()
  await expect(page.locator("[data-row-id]").filter({ hasText: USER.email })).toHaveCount(0)

  expect(errors).toEqual([])
})
