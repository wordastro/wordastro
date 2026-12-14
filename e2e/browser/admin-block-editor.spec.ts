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
