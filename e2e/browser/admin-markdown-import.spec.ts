import { expect, test } from "./admin-session.ts"

// Markdown import (docs/21 §9.1): loading a `.md` file maps frontmatter into the title/excerpt
// fields and puts the body into the editor.
test("imports a Markdown file with frontmatter into the entry editor", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  await page.goto("/wa-admin/posts/new?editor=markdown")
  await page.locator("[data-markdown-import]").setInputFiles({
    name: "imported.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(
      '---\ntitle: "Imported post"\nexcerpt: "Imported excerpt"\n---\n\n# Imported body\n\nSome text.\n',
    ),
  })
  await expect(
    page.getByText("Document source").or(page.getByRole("textbox", { name: "Document source" })),
  ).toBeVisible()
  const engine = page.getByRole("group", { name: "Editor mode" })
  await engine.getByRole("button", { name: "Write" }).click()
  await expect(page.getByLabel("Add title")).toHaveValue("Imported post")
  await expect(page.getByRole("textbox", { name: "Content" })).toHaveValue(
    "# Imported body\n\nSome text.\n",
  )
  await page.getByRole("button", { name: "Save draft" }).click()
  await expect(page.getByText(/draft saved\./i)).toBeVisible()
  const entryId = new URL(page.url()).pathname.split("/").pop() ?? ""
  const headers = { "X-WA-Request": "1", Origin: origin }
  const entry = (await (await request.get(`/wa-api/entries/${entryId}`, { headers })).json())
    .data as { title: string; excerpt: string; content: string }
  expect(entry).toMatchObject({
    title: "Imported post",
    excerpt: "Imported excerpt",
    content: "# Imported body\n\nSome text.\n",
  })
  const jsonHeaders = { ...headers, "Content-Type": "application/json" }
  await request.delete(`/wa-api/entries/${entryId}`, { headers: jsonHeaders })
  await request.delete(`/wa-api/entries/${entryId}?permanent=1`, { headers: jsonHeaders })
})

test("imports an MDX file and keeps the mdx content format", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  await page.goto("/wa-admin/posts/new?editor=markdown")
  await page.locator("[data-markdown-import]").setInputFiles({
    name: "imported.mdx",
    mimeType: "text/mdx",
    buffer: Buffer.from('---\ntitle: "MDX post"\n---\n\n# MDX body\n\nSome text.\n'),
  })
  await expect(page.getByRole("combobox", { name: "Content format" })).toHaveValue("mdx")
  const engine = page.getByRole("group", { name: "Editor mode" })
  await engine.getByRole("button", { name: "Write" }).click()
  await expect(page.getByRole("textbox", { name: "Content" })).toHaveValue(
    "# MDX body\n\nSome text.\n",
  )
  await page.getByRole("button", { name: "Save draft" }).click()
  await expect(page.getByText(/draft saved\./i)).toBeVisible()
  const entryId = new URL(page.url()).pathname.split("/").pop() ?? ""
  const headers = { "X-WA-Request": "1", Origin: origin }
  const entry = (await (await request.get(`/wa-api/entries/${entryId}`, { headers })).json())
    .data as { title: string; contentFormat: string; content: string }
  expect(entry).toMatchObject({
    title: "MDX post",
    contentFormat: "mdx",
    content: "# MDX body\n\nSome text.\n",
  })
  await page
    .getByRole("toolbar", { name: "Editor toolbar" })
    .getByRole("button", { name: "Publish" })
    .click()
  await expect(page.getByText("Post published.")).toBeVisible()
  const permalink = await page.getByTestId("permalink").getAttribute("href")
  if (!permalink) throw new Error("the permalink is missing")
  await page.goto(permalink)
  await expect(page.getByRole("heading", { level: 1, name: "MDX post" })).toBeVisible()
  await expect(page.getByRole("heading", { level: 1, name: "MDX body" })).toBeVisible()
  await expect(page.getByText("Some text.")).toBeVisible()
  const download = await request.get(`/wa-api/entries/${entryId}/markdown`, { headers })
  expect(download.headers()["content-disposition"]).toContain(".mdx")
  const jsonHeaders = { ...headers, "Content-Type": "application/json" }
  await request.delete(`/wa-api/entries/${entryId}`, { headers: jsonHeaders })
  await request.delete(`/wa-api/entries/${entryId}?permanent=1`, { headers: jsonHeaders })
})
