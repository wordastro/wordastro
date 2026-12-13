import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"

// Tools end to end: the Tools index, Site Health (Status and Info tabs), Scheduled Actions,
// an export download and a dry run import of that file. The first admin may already exist.
const EMAIL = "first@example.com"
const PASSWORD = "correct-horse-battery"

test("uses the admin tools", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))

  await request.post("/wa-api/auth/sign-up/email", {
    headers: { "X-WA-Request": "1", Origin: origin },
    data: { email: EMAIL, password: PASSWORD, name: "First User" },
  })
  await page.goto("/wa-admin/login")
  await page.getByLabel("Email Address").fill(EMAIL)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Log In" }).click()
  await expect(page).toHaveURL(/\/wa-admin$/)

  await page.goto("/wa-admin/tools")
  await expect(page.getByRole("heading", { name: "Tools", level: 1 })).toBeVisible()
  await expect(page.getByTestId("revisions-card")).toBeVisible()

  await page.getByRole("link", { name: "Site Health" }).first().click()
  await expect(page).toHaveURL(/\/wa-admin\/tools\/site-health$/)
  await expect(page.locator("[data-check='migrations']")).toHaveAttribute("data-status", "good")
  await expect(page.locator("[data-check='encryption_key']")).toHaveAttribute("data-status", "good")
  await page.getByRole("tab", { name: "Info" }).click()
  await expect(page.getByRole("button", { name: "Copy report" })).toBeVisible()
  await expect(page.getByRole("cell", { name: "Platform profile" })).toBeVisible()

  await page.goto("/wa-admin/tools/scheduled-actions")
  await expect(page.getByRole("heading", { name: "Scheduled Actions" })).toBeVisible()

  await page.goto("/wa-admin/tools/export")
  const downloading = page.waitForEvent("download")
  await page.getByRole("button", { name: "Download Export File" }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toMatch(/\.json$/)
  const path = testInfo.outputPath("export.json")
  await download.saveAs(path)
  const exported = JSON.parse(await readFile(path, "utf8"))
  expect(Array.isArray(exported.collections)).toBe(true)

  await page.goto("/wa-admin/tools/import")
  await page.getByLabel("Choose a file from your computer").setInputFiles(path)
  await page.getByRole("button", { name: "Upload file and preview" }).click()
  const summary = page.getByTestId("import-summary")
  await expect(summary).toBeVisible()
  await expect(summary).toContainText("The file holds")
  await expect(summary.getByRole("button", { name: "Run import" })).toBeVisible()

  expect(errors).toEqual([])
})
