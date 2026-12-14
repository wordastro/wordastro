import { expect, test } from "@playwright/test"

// Settings end to end: each page changes one field, saves, reloads and restores it.
// The first admin may already exist (another spec ran first); its password is never changed.
const EMAIL = "first@example.com"
const PASSWORD = "correct-horse-battery"

const PAGES = [
  { path: "writing", label: "Default Post Format", value: "quote" },
  { path: "reading", label: "Blog pages show at most", value: "9" },
  { path: "discussion", label: "Number of levels", value: "6" },
  { path: "media", label: "Thumbnail Width", value: "160" },
  { path: "permalinks", label: "Category base", value: "topics" },
  { path: "privacy", label: "Change your Privacy Policy page", value: "01PRIVACY" },
  { path: "security", label: "Script Content Security Policy", value: "enforce" },
  { path: "site", label: "Title separator", value: "·" },
]

test("saves every settings page and restores the original value", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(150_000)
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

  const menu = page.getByRole("navigation", { name: "Main menu" })
  await expect(menu.getByRole("link", { name: "Settings", exact: true })).toBeVisible()

  for (const entry of PAGES) {
    await page.goto(`/wa-admin/settings/${entry.path}`)
    const field = page.getByLabel(entry.label)
    const original = await field.inputValue()
    if (original === entry.value) throw new Error(`${entry.path} already holds the test value`)
    if (await field.evaluate((node) => node.tagName === "SELECT"))
      await field.selectOption(entry.value)
    else await field.fill(entry.value)
    await page.getByRole("button", { name: "Save Changes" }).click()
    await expect(page.getByText("Settings saved.")).toBeVisible()
    await page.reload()
    await expect(page.getByLabel(entry.label)).toHaveValue(entry.value)

    if (await field.evaluate((node) => node.tagName === "SELECT"))
      await field.selectOption(original)
    else await field.fill(original)
    await page.getByRole("button", { name: "Save Changes" }).click()
    await expect(page.getByText("Settings saved.")).toBeVisible()
    await page.reload()
    await expect(page.getByLabel(entry.label)).toHaveValue(original)
  }

  expect(errors).toEqual([])
})
