import { expect, test } from "./admin-session.ts"

// Markdown entry editor end to end: toolbar commands, server preview, publish and the site render;
// an old blocks entry opens converted to Markdown and saves as Markdown.
// The admin session comes from admin.setup.ts.
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
)

test("writes Markdown with the toolbar, previews, publishes and renders on the site", async ({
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

  await page.goto("/wa-admin/posts/new?editor=markdown")
  await page.getByRole("textbox", { name: "Add title" }).fill("Burrow notebook")
  const editor = page.getByRole("textbox", { name: "Content" })
  const tools = page.getByRole("toolbar", { name: "Formatting toolbar" })

  await tools.getByRole("button", { name: "Heading" }).click()
  await page.keyboard.type("Field log")
  await page.keyboard.press("Enter")
  await tools.getByRole("button", { name: "Bulleted list" }).click()
  await page.keyboard.type("Claws")
  await page.keyboard.press("Enter")
  await page.keyboard.type("Snout")
  await page.keyboard.press("Enter")
  await tools.getByRole("button", { name: "Bulleted list" }).click()
  await page.keyboard.press("Enter")
  await tools.getByRole("button", { name: "Bold" }).click()
  await page.keyboard.type("deep")
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowRight")
  await page.keyboard.type(" burrows.")
  await page.keyboard.press("Enter")
  await tools.getByRole("button", { name: "Link" }).click()
  await page.keyboard.type("https://example.com/")
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Enter")
  await tools.getByRole("button", { name: "Insert image" }).click()
  const dialog = page.getByRole("dialog", { name: "Insert image" })
  await dialog.getByRole("searchbox", { name: "Search media" }).fill(image)
  await expect(dialog.getByRole("link", { name: "Upload files" })).toBeVisible()
  await dialog.getByRole("button", { name: image }).click()
  await expect(editor).toHaveValue(/## Field log/)
  await expect(editor).toHaveValue(/- Claws\n- Snout/)
  await expect(editor).toHaveValue(/\*\*deep\*\*/)
  await expect(editor).toHaveValue(/!\[[^\]]*\]\([^)]+\)/)
  // Carta renders the live preview next to the Markdown text while typing.
  await expect(
    page.locator(".carta-renderer").getByRole("heading", { level: 2, name: "Field log" }),
  ).toBeVisible()

  // Preview renders through the site's Markdown converter and Blocks renderer.
  await tools.getByRole("button", { name: "Preview", exact: true }).click()
  const content = page.getByRole("region", { name: "Content" })
  await expect(content.getByRole("heading", { level: 2, name: "Field log" })).toBeVisible()
  await expect(content.locator("li")).toHaveText(["Claws", "Snout"])
  await expect(content.locator("strong", { hasText: "deep" })).toBeVisible()
  await expect(content.locator("img")).toBeVisible()

  await tools.getByRole("button", { name: "Write", exact: true }).click()
  const bar = page.getByRole("toolbar", { name: "Editor toolbar" })
  await bar.getByRole("button", { name: "Publish" }).click()
  await expect(page.getByText("Post published.")).toBeVisible()

  const permalink = await page.getByTestId("permalink").getAttribute("href")
  if (!permalink) throw new Error("the permalink is missing")
  await page.goto(permalink)
  const article = page.locator("article")
  await expect(article.getByRole("heading", { level: 2, name: "Field log" })).toBeVisible()
  await expect(article.locator("li")).toHaveText(["Claws", "Snout"])
  await expect(article.locator("strong", { hasText: "deep" })).toBeVisible()
  await expect(article.locator("img")).toBeVisible()

  // Remove the upload so the storage stays clean.
  await page.goto("/wa-admin/media?mode=list")
  const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: image }) })
  await row.getByRole("button", { name: "Delete Permanently" }).click()
  await expect(page.getByText("1 media file permanently deleted.")).toBeVisible()

  expect(errors).toEqual([])
})

test("converts an old blocks entry to Markdown when opened and saved", async ({
  page,
}, testInfo) => {
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const content = [
    {
      _type: "core/heading",
      _key: "h1",
      _version: 1,
      attrs: { level: 2, text: { spans: [{ text: "Old heading", marks: [] }], markDefs: [] } },
    },
    {
      _type: "core/list",
      _key: "l1",
      _version: 1,
      attrs: { ordered: false },
      children: [
        {
          _type: "core/list-item",
          _key: "i1",
          _version: 1,
          attrs: { text: { spans: [{ text: "Claws", marks: [] }], markDefs: [] } },
        },
        {
          _type: "core/list-item",
          _key: "i2",
          _version: 1,
          attrs: { text: { spans: [{ text: "Snout", marks: [] }], markDefs: [] } },
        },
      ],
    },
  ]
  const created = await page.request.post("/wa-api/entries", {
    headers,
    data: { collection: "posts", title: "Old blocks", contentFormat: "blocks", content },
  })
  expect(created.status(), await created.text()).toBe(201)
  const { id } = (await created.json()).data as { id: string }

  await page.goto(`/wa-admin/posts/${id}?editor=markdown`)
  await expect(page.getByText(/This entry used blocks/)).toBeVisible()
  const editor = page.getByRole("textbox", { name: "Content" })
  await expect(editor).toHaveValue(/## Old heading/)
  await expect(editor).toHaveValue(/- Claws\n- Snout/)

  const bar = page.getByRole("toolbar", { name: "Editor toolbar" })
  await bar.getByRole("button", { name: "Publish" }).click()
  await expect(page.getByText("Post published.")).toBeVisible()

  const stored = await page.request.get(`/wa-api/entries/${id}`, { headers })
  const { data } = (await stored.json()) as {
    data: { contentFormat: string; content: string }
  }
  expect(data.contentFormat).toBe("markdown")
  expect(data.content).toContain("## Old heading")
  expect(data.content).toContain("- Claws")

  const permalink = await page.getByTestId("permalink").getAttribute("href")
  if (!permalink) throw new Error("the permalink is missing")
  await page.goto(permalink)
  const article = page.locator("article")
  await expect(article.getByRole("heading", { level: 2, name: "Old heading" })).toBeVisible()
  await expect(article.locator("li")).toHaveText(["Claws", "Snout"])
})

test("publishes a Quick Draft Markdown entry to the site", async ({ page }) => {
  const title = `Burrow field notes ${Date.now()}`
  await page.goto("/wa-admin")
  await page.getByLabel("Title").fill(title)
  await page
    .getByLabel("Content")
    .fill(
      "## Tunnel types\n\n- Short\n- Long\n  1. Deep\n\nWombats *dig* fast.\n\n```js\nconst burrow = 1\n```",
    )
  await page.getByRole("button", { name: "Save Draft" }).click()
  await expect(page.getByText("Draft saved.")).toBeVisible()
  await page.goto("/wa-admin/posts")
  await page.getByRole("table").getByRole("link", { name: title }).click()
  await page
    .getByRole("toolbar", { name: "Editor toolbar" })
    .getByRole("button", { name: "Publish", exact: true })
    .click()

  const permalink = await page.getByTestId("permalink").getAttribute("href")
  if (!permalink) throw new Error("the permalink is missing")
  await page.goto(permalink)
  const article = page.locator("article")
  const heading = article.getByRole("heading", { level: 2, name: "Tunnel types" })
  await expect(heading).toBeVisible()
  await expect(heading).toHaveAttribute("id", "tunnel-types")
  await expect(article.locator(":scope ul > li")).toHaveCount(2)
  await expect(article.locator("ol > li")).toHaveText("Deep")
  await expect(article.locator("em", { hasText: "dig" })).toBeVisible()
  await expect(article.locator("pre.astro-code")).toBeVisible()
  await expect(article.locator("pre.astro-code code span").first()).toBeVisible()
})

test("opens posts in the Carta Markdown editor and pages in the block editor", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const created = await request.post("/wa-api/entries", {
    headers,
    data: {
      collection: "pages",
      title: "Block page",
      contentFormat: "blocks",
      content: [
        {
          _type: "core/heading",
          _key: "h1",
          _version: 1,
          attrs: {
            level: 2,
            text: { spans: [{ text: "Block heading", marks: [] }], markDefs: [] },
          },
        },
      ],
    },
  })
  expect(created.status(), await created.text()).toBe(201)
  const { id } = (await created.json()).data as { id: string }
  try {
    await page.goto("/wa-admin/posts/new")
    await expect(page).toHaveURL(/\/wa-admin\/appearance\/posts\/new$/)
    await expect(page.locator("[data-markdown-editor]")).toBeVisible()
    await expect(page.locator("[data-carta-editor]")).toBeVisible()
    await expect(page.locator("[data-posts-sidebar]")).toBeVisible()
    await expect(page.getByRole("textbox", { name: "Content" })).toBeVisible()

    await page.goto(`/wa-admin/pages/${id}`)
    await expect(page.locator("[data-block-editor]")).toBeVisible()
    await expect(page.getByRole("region", { name: "Content" })).toContainText("Block heading")
    await page.getByRole("link", { name: "Markdown / MDX" }).click()
    await expect(page.locator("[data-markdown-editor]")).toBeVisible()
    await expect(page.locator("[data-carta-editor]")).toBeVisible()
    await expect(page.getByRole("link", { name: "Block editor" })).toBeVisible()
  } finally {
    const jsonHeaders = { ...headers, "Content-Type": "application/json" }
    await request.delete(`/wa-api/entries/${id}`, { headers: jsonHeaders })
    await request.delete(`/wa-api/entries/${id}?permanent=1`, { headers: jsonHeaders })
  }
})
