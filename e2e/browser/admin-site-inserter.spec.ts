import { expect, type Page, test } from "./admin-session.ts"

async function dragToCanvas(
  page: Page,
  source: { x: number; y: number; width: number; height: number },
) {
  const frame = page.frameLocator("iframe[title='Editor canvas']")
  const target = await frame.locator("[data-wa-design]").boundingBox()
  if (!target) throw new Error("missing canvas box")
  const x = target.x + 140
  const y = target.y + 180
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2)
  await page.mouse.down()
  await page.mouse.move(source.x + source.width / 2 + 16, source.y + source.height / 2 + 16, {
    steps: 4,
  })
  await page.mouse.move(x, y, { steps: 10 })
  await page.mouse.up()
  return { x, y }
}

// Site editor inserter (docs/21 §6): blocks and section patterns drag onto the canvas, the
// BejamasUI popover closes on outside clicks, and right-click opens the block toolbar instead of
// the browser's native context menu.
test("drags blocks and patterns onto the canvas and closes the popover on outside clicks", async ({
  page,
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.goto("/wa-admin/appearance/editor")
  const toggle = page.getByRole("button", { name: "Block inserter" })
  await toggle.click()
  const panel = page.getByRole("region", { name: "Block inserter" })
  await expect(panel).toBeVisible()
  const frame = page.frameLocator("iframe[title='Editor canvas']")

  const listsBefore = await frame.locator("[data-wa-type='core/list']").count()
  const listButton = panel.getByRole("button", { name: "List", exact: true })
  const listBox = await listButton.boundingBox()
  if (!listBox) throw new Error("missing List button")
  await dragToCanvas(page, listBox)
  await expect
    .poll(() => frame.locator("[data-wa-type='core/list']").count(), { timeout: 10_000 })
    .toBeGreaterThan(listsBefore)

  await page.getByRole("tab", { name: "Patterns" }).click()
  const pattern = page.getByRole("button", { name: "Text section", exact: true })
  const patternBox = await pattern.boundingBox()
  if (!patternBox) throw new Error("missing pattern button")
  await dragToCanvas(page, patternBox)
  await expect(
    frame.locator("[data-wa-type='core/group']", { hasText: "New section" }).first(),
  ).toBeVisible({ timeout: 10_000 })

  // Opening the AI panel from the toolbar closes the popover.
  await page.getByRole("button", { name: "AI assistant" }).click()
  await expect(page.locator('aside[aria-label="AI assistant"]')).toBeVisible()
  await expect(panel).toBeHidden()
  // Clicking inside the canvas iframe also closes it.
  await toggle.click()
  await expect(panel).toBeVisible()
  await frame.locator("[data-wa-design]").click({ position: { x: 500, y: 300 } })
  await expect(panel).toBeHidden()
  expect(errors).toEqual([])
})

test("replaces the browser context menu with the block options menu on right click", async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.goto("/wa-admin/appearance/editor")
  await expect(page.getByRole("button", { name: "Block inserter" })).toBeVisible()
  const parentPrevented = await page.evaluate(() => {
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true })
    document.querySelector("[data-site-editor]")?.dispatchEvent(event)
    return event.defaultPrevented
  })
  expect(parentPrevented).toBe(true)

  const frame = page.frameLocator("iframe[title='Editor canvas']")
  const heading = frame.locator("[data-wa-type='core/heading']").first()
  await expect(heading).toBeVisible()
  const before = await frame.locator("[data-wa-type='core/heading']").count()
  await heading.click({ button: "right" })
  const menu = frame.getByRole("menu", { name: "Block options" })
  await expect(menu).toBeVisible()
  for (const label of [
    "Copy",
    "Cut",
    "Duplicate",
    "Add before",
    "Add after",
    "Add note",
    "Copy styles",
    "Paste styles",
    "Group",
    "Lock",
    "Rename",
    "Hide",
    "Create pattern",
    "Edit as HTML",
    "Delete",
  ]) {
    await expect(menu).toContainText(label)
  }
  await expect(menu.getByRole("menuitem", { name: /Duplicate/ })).toContainText("Ctrl+Shift+D")
  await expect(menu.getByRole("menuitem", { name: /Delete/ })).toContainText("Shift+Alt+Z")
  await menu.getByRole("menuitem", { name: /Duplicate/ }).click()
  await expect(menu).toHaveCount(0)
  await expect
    .poll(() => frame.locator("[data-wa-type='core/heading']").count(), { timeout: 10_000 })
    .toBeGreaterThan(before)
  const framePrevented = await frame.locator("[data-wa-design]").evaluate((node) => {
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true })
    node.dispatchEvent(event)
    return event.defaultPrevented
  })
  expect(framePrevented).toBe(true)
})
