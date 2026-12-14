import { expect, type Page, test } from "./admin-session.ts"

// Block editor end to end (docs/07 §4): a post written with the inserter and the slash command,
// reordered, published, rendered on the site and reloaded into the same tree.
// The admin session comes from admin.setup.ts.
const TITLE = "Burrow notebook"

/** Top-level block types in canvas order. */
const topLevel = (page: Page) =>
  page
    .getByRole("region", { name: "Content" })
    .locator(":scope > [data-type]")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-type")))

test("writes, reorders and publishes a post in the block editor", async ({ page }) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))

  await page.goto("/wa-admin/posts/new")
  await page.getByRole("textbox", { name: "Add title" }).fill(TITLE)
  const bar = page.getByRole("toolbar", { name: "Editor toolbar" })

  // Heading through the inserter search.
  await bar.getByRole("button", { name: "Block inserter" }).click()
  const inserter = page.getByRole("region", { name: "Block inserter" })
  await inserter.getByRole("searchbox", { name: "Search blocks" }).fill("head")
  await inserter.getByRole("button", { name: "Heading" }).click()
  await expect(page.getByRole("textbox", { name: "Heading" })).toBeFocused()
  await page.keyboard.type("Field log")

  // Enter starts a paragraph and keystrokes right after it land there; the toolbar's Bold marks one word.
  await page.keyboard.press("Enter")
  await page.keyboard.type("Wombats dig ")
  await expect(page.getByRole("textbox", { name: "Heading" })).toHaveText("Field log")
  await expect(page.getByRole("textbox", { name: "Paragraph" })).toHaveText("Wombats dig")
  const tools = page.getByRole("toolbar", { name: "Block tools" })
  // Typing hides the floating block toolbar until the mouse moves, as in the reference editor.
  await expect(tools).toBeHidden()
  await page.mouse.move(700, 600)
  await tools.getByRole("button", { name: "Bold" }).click()
  await page.keyboard.type("deep")
  await page.mouse.move(700, 620)
  await tools.getByRole("button", { name: "Bold" }).click()
  await page.keyboard.type(" burrows.")

  // "/" in a new empty paragraph opens the block menu; the list replaces the paragraph.
  await page.keyboard.press("Enter")
  await page.keyboard.type("/lis")
  await page.getByRole("option", { name: "List", exact: true }).click()
  await expect(page.getByRole("textbox", { name: "List item" })).toBeFocused()
  await page.keyboard.type("Claws")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Snout")
  expect(await topLevel(page)).toEqual(["core/heading", "core/paragraph", "core/list"])

  // Move the paragraph above the heading.
  await page.getByRole("textbox", { name: "Paragraph" }).click()
  await tools.getByRole("button", { name: "Move up" }).click()
  const order = ["core/paragraph", "core/heading", "core/list"]
  expect(await topLevel(page)).toEqual(order)

  await bar.getByRole("button", { name: "Publish" }).click()
  await expect(page.getByText("Post published.")).toBeVisible()

  // Reloading the editor shows the same tree.
  await page.reload()
  await expect(page.getByRole("textbox", { name: "Heading" })).toHaveText("Field log")
  expect(await topLevel(page)).toEqual(order)
  const paragraph = page.getByRole("textbox", { name: "Paragraph" })
  await expect(paragraph).toHaveText("Wombats dig deep burrows.")
  await expect(paragraph.locator("strong")).toHaveText("deep")
  await expect(page.getByRole("textbox", { name: "List item" })).toHaveText(["Claws", "Snout"])

  // The site renders the blocks.
  const permalink = await page.getByTestId("permalink").getAttribute("href")
  if (!permalink) throw new Error("the permalink is missing")
  await page.goto(permalink)
  const article = page.locator("article")
  await expect(article.getByRole("heading", { level: 2, name: "Field log" })).toBeVisible()
  await expect(article.locator("strong", { hasText: "deep" })).toBeVisible()
  await expect(article.getByRole("listitem")).toHaveText(["Claws", "Snout"])
  const text = (await article.textContent()) ?? ""
  expect(text.indexOf("Wombats dig")).toBeLessThan(text.indexOf("Field log"))

  expect(errors).toEqual([])
})

// A valid 1x1 PNG for the featured image.
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
)

test("adds blocks from the quick inserter, drags them and sets a featured image", async ({
  page,
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const image = `burrow-${Date.now()}`
  await page.goto("/wa-admin/media")
  await page
    .getByLabel("Select Files")
    .setInputFiles({ name: `${image}.png`, mimeType: "image/png", buffer: PIXEL })
  await page.getByRole("button", { name: "Upload", exact: true }).click()
  await expect(page.getByText("1 file uploaded.")).toBeVisible()

  await page.goto("/wa-admin/posts/new")
  await page.getByRole("textbox", { name: "Add title" }).fill("Burrow map")

  // The canvas "+" opens the quick inserter: search, pick, type.
  await page.getByRole("button", { name: "Add block" }).first().click()
  const quick = page.getByRole("dialog", { name: "Quick inserter" })
  await quick.getByRole("searchbox", { name: "Search blocks" }).fill("head")
  await quick.getByRole("button", { name: "Heading" }).click()
  await expect(quick).toBeHidden()
  await expect(page.getByRole("textbox", { name: "Heading" })).toBeFocused()
  await page.keyboard.type("Tunnels")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Wombats dig.")
  expect(await topLevel(page)).toEqual(["core/heading", "core/paragraph"])

  // The drag handle moves a block with the arrow keys…
  const tools = page.getByRole("toolbar", { name: "Block tools" })
  await page.mouse.move(700, 600)
  await tools.getByRole("button", { name: "Drag" }).focus()
  await page.keyboard.press("ArrowUp")
  expect(await topLevel(page)).toEqual(["core/paragraph", "core/heading"])

  // …and by dragging it below another block.
  const heading = page
    .getByRole("region", { name: "Content" })
    .locator(":scope > [data-type='core/heading']")
  const box = await heading.boundingBox()
  if (!box) throw new Error("the heading is not visible")
  await page.getByRole("textbox", { name: "Paragraph" }).click()
  await page.mouse.move(700, 620)
  await tools.getByRole("button", { name: "Drag" }).dragTo(heading, {
    targetPosition: { x: 20, y: box.height - 2 },
  })
  await expect.poll(() => topLevel(page)).toEqual(["core/heading", "core/paragraph"])

  // The Post tab's featured image picker.
  await page.getByRole("tab", { name: "Post" }).click()
  await page.getByRole("button", { name: "Set featured image" }).click()
  await page.getByRole("radio", { name: image }).check()
  await page.keyboard.press("Escape")
  await expect(page.locator("[data-featured-preview]")).toBeVisible()

  const bar = page.getByRole("toolbar", { name: "Editor toolbar" })
  await bar.getByRole("button", { name: "Publish" }).click()
  await expect(page.getByText("Post published.")).toBeVisible()
  await expect(page.getByRole("radio", { name: image, includeHidden: true })).toBeChecked()
  await expect(page.locator("[data-featured-preview]")).toBeAttached()
  expect(await topLevel(page)).toEqual(["core/heading", "core/paragraph"])

  // Remove the upload so the storage stays clean.
  await page.goto("/wa-admin/media?mode=list")
  const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: image }) })
  await row.getByRole("button", { name: "Delete Permanently" }).click()
  await expect(page.getByText("1 media file permanently deleted.")).toBeVisible()

  expect(errors).toEqual([])
})
