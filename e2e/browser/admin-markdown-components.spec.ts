import { expect, test } from "./admin-session.ts"

// Markdown body components (docs/21 §9.1): the editor's Insert component dialog adds a
// `:::wa{type="…"}` directive and Preview renders it through the template component runtime.
test("inserts a template component directive and renders it in preview", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const name = `site/MdCard${Date.now() % 100000}`
  const pushed = await request.post("/wa-api/components", {
    headers,
    data: {
      name,
      label: "MdCard",
      document: {
        version: 1,
        props: [],
        bindings: [],
        slots: [],
        assets: [],
        body: [
          {
            t: "el",
            tag: "article",
            attrs: [{ n: "class", v: { t: "lit", v: "flex flex-col gap-2" } }],
            children: [
              { t: "el", tag: "h2", attrs: [], children: [{ t: "text", v: "Markdown card" }] },
            ],
          },
        ],
      },
    },
  })
  expect(pushed.status(), await pushed.text()).toBe(201)

  await page.goto("/wa-admin/posts/new?editor=markdown")
  await page
    .getByRole("toolbar", { name: "Formatting toolbar" })
    .getByRole("button", { name: "Insert component" })
    .click()
  const dialog = page.getByRole("dialog", { name: "Insert component" })
  await expect(dialog).toBeVisible()
  await dialog.getByRole("button", { name: /MdCard/ }).click()
  const editor = page.getByRole("textbox", { name: "Content" })
  await expect(editor).toHaveValue(new RegExp(`:::wa\\{type="${name}"\\}`))
  await expect(editor).toHaveValue(/"attrs"/)

  await page
    .getByRole("toolbar", { name: "Formatting toolbar" })
    .getByRole("button", { name: "Preview" })
    .click()
  const content = page.getByRole("region", { name: "Content" })
  await expect(content.getByRole("heading", { level: 2, name: "Markdown card" })).toBeVisible()

  await page.getByLabel("Add title").fill("Markdown component post")
  await page
    .getByRole("toolbar", { name: "Editor toolbar" })
    .getByRole("button", { name: "Publish" })
    .click()
  await expect(page.getByText("Post published.")).toBeVisible()
  const permalink = await page.getByTestId("permalink").getAttribute("href")
  if (!permalink) throw new Error("the permalink is missing")
  await page.goto(permalink)
  await expect(
    page.locator("article").getByRole("heading", { level: 2, name: "Markdown card" }),
  ).toBeVisible()
  const entryId = new URL(page.url()).pathname.split("/").filter(Boolean).pop() ?? ""
  const list = await request.get("/wa-api/entries?collection=posts", { headers })
  const items = (await list.json()).data.items as { id: string; slug: string }[]
  const match = items.find((item) => item.slug && permalink.includes(item.slug))
  if (match ?? entryId) {
    const id = match?.id ?? entryId
    const jsonHeaders = { ...headers, "Content-Type": "application/json" }
    await request.delete(`/wa-api/entries/${id}`, { headers: jsonHeaders })
    await request.delete(`/wa-api/entries/${id}?permanent=1`, { headers: jsonHeaders })
  }
})

test("binds a component prop to an entry field in Markdown", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const stamp = Date.now() % 100000
  const name = `site/BindCard${stamp}`
  const pushed = await request.post("/wa-api/components", {
    headers,
    data: {
      name,
      label: "BindCard",
      document: {
        version: 1,
        props: [{ name: "title", type: "string", required: false, default: "Fallback title" }],
        bindings: [{ prop: "title", local: "title", default: "Fallback title" }],
        slots: [],
        assets: [],
        body: [
          {
            t: "el",
            tag: "h2",
            attrs: [],
            children: [{ t: "expr", e: { t: "var", name: "title" } }],
          },
        ],
      },
    },
  })
  expect(pushed.status(), await pushed.text()).toBe(201)
  const slug = `bound-${stamp}`
  const directive = `:::wa{type="${name}"}\n\`\`\`json\n${JSON.stringify({
    attrs: { bindings: { title: { source: "entry", field: "title" } } },
  })}\n\`\`\`\n:::\n`
  const created = await request.post("/wa-api/entries", {
    headers,
    data: {
      collection: "posts",
      title: "Bound entry title",
      slug,
      contentFormat: "markdown",
      content: directive,
    },
  })
  expect(created.status(), await created.text()).toBe(201)
  const entryId = (await created.json()).data.id as string
  const published = await request.post(`/wa-api/entries/${entryId}/publish`, {
    headers,
    data: {},
  })
  expect(published.status(), await published.text()).toBe(200)
  await page.goto(`/${slug}/`)
  await expect(
    page.locator("article").getByRole("heading", { level: 2, name: "Bound entry title" }),
  ).toBeVisible()
  const jsonHeaders = { ...headers, "Content-Type": "application/json" }
  await request.delete(`/wa-api/entries/${entryId}`, { headers: jsonHeaders })
  await request.delete(`/wa-api/entries/${entryId}?permanent=1`, { headers: jsonHeaders })
})
