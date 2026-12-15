import { expect, test } from "./admin-session.ts"

// Google News sitemap (docs/11 seo §8): recently published articles appear with publication data.
test("lists recently published articles in the news sitemap", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const stamp = Date.now()
  const slug = `news-sitemap-${stamp}`
  const title = `Fresh ridge report ${stamp}`
  const created = await request.post(`${origin}/wa-api/entries`, {
    headers,
    data: { collection: "posts", title, slug, contentFormat: "markdown", content: "Fresh body" },
  })
  expect(created.status(), await created.text()).toBe(201)
  const entry = (await created.json()).data as { id: string }
  const published = await request.post(`${origin}/wa-api/entries/${entry.id}/publish`, {
    headers,
    data: {},
  })
  expect(published.status(), await published.text()).toBe(200)
  try {
    const response = await request.get(`${origin}/sitemap-news.xml`)
    expect(response.status()).toBe(200)
    const xml = await response.text()
    expect(xml).toContain("<news:news>")
    expect(xml).toContain(`/${slug}/`)
    expect(xml).toContain(`<news:title>${title}</news:title>`)
  } finally {
    await request.delete(`${origin}/wa-api/entries/${entry.id}`, {
      headers: { ...headers, "Content-Type": "application/json" },
    })
    await request.delete(`${origin}/wa-api/entries/${entry.id}?permanent=1`, {
      headers: { ...headers, "Content-Type": "application/json" },
    })
  }
})
