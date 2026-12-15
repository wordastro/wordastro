import { expect, test } from "./admin-session.ts"

// Site editor autosave draft (docs/20): unsaved canvas edits are stored as a draft after a debounce,
// offered for restoring on reload, and cleared by saving or discarding.
test("autosaves the home design draft and restores or discards it", async ({ page, request }) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const firstTitle = `Draft hero ${Date.now()}`
  const secondTitle = `Discarded hero ${Date.now()}`

  await page.goto("/wa-admin/appearance/editor")
  const canvas = page.frameLocator("iframe[title='Editor canvas']")
  const heading = canvas.locator("[data-wa-type='core/heading'] h1").first()
  await expect(heading).toBeVisible()
  const liveTitle = await heading.textContent()

  await heading.click()
  const text = canvas.getByRole("textbox", { name: "Text" })
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type(firstTitle)
  await expect(text).toHaveText(firstTitle)
  const status = page.locator("[data-draft-status]")
  await expect(status).toContainText("Draft saved at", { timeout: 10_000 })

  await page.reload()
  const banner = page.locator("[data-draft-banner]")
  await expect(banner).toBeVisible()
  await expect(banner).toContainText("An autosaved draft from")
  await expect(heading).not.toHaveText(firstTitle)
  await banner.getByRole("button", { name: "Restore draft" }).click()
  await expect(banner).toHaveCount(0)
  await expect(heading).toHaveText(firstTitle)
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Design saved.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled()

  await heading.click()
  const secondText = canvas.getByRole("textbox", { name: "Text" })
  await expect(secondText).toBeVisible()
  await secondText.click()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type(secondTitle)
  await expect(secondText).toHaveText(secondTitle)
  await expect(status).toContainText("Draft saved at", { timeout: 10_000 })
  await page.reload()
  await expect(banner).toBeVisible()
  await banner.getByRole("button", { name: "Discard draft" }).click()
  await expect(banner).toHaveCount(0)
  await expect(heading).toHaveText(firstTitle)
  const draft = await request.get("/wa-api/site-design/autosave")
  expect((await draft.json()).data).toBeNull()
  expect(liveTitle).toBeTruthy()
  expect(errors).toEqual([])
})
