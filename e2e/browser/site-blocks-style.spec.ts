import { expect, test } from "./admin-session.ts"

// A block's style object reaches the site (docs/08 §10): the free value `p-[13px]` and a colour
// token compile into the runtime delta stylesheet linked from the page head.

test("renders block style free values and colour tokens on the site", async ({
  page,
}, testInfo) => {
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const slug = `styled-blocks-${Date.now()}`
  const paragraph = {
    _type: "core/paragraph",
    _key: "p1",
    attrs: { text: { spans: [{ text: "Styled paragraph" }] } },
    style: { spacing: { padding: { all: "13px" } }, color: { text: "accent-1" } },
    className: "md:mt-[7px] not-a-tailwind-class",
  }

  const created = await page.request.post("/wa-api/entries", {
    headers,
    data: { collection: "posts", title: "Styled blocks", slug, content: [paragraph] },
  })
  expect(created.status(), await created.text()).toBe(201)
  const { id, content } = (await created.json()).data as {
    id: string
    content: { className?: string }[]
  }
  expect(content[0]?.className).toBe("md:mt-[7px]")
  const published = await page.request.post(`/wa-api/entries/${id}/publish`, { headers, data: {} })
  expect(published.status(), await published.text()).toBe(200)

  await page.goto(`/${slug}/`)
  const text = page.getByText("Styled paragraph")
  await expect(text).toBeVisible()
  await expect(text).toHaveClass(/p-\[13px\]/)
  const href = await page.locator('head link[href^="/wa-css/"]').getAttribute("href")
  expect(href).toBe(`/wa-css/${id}.${href?.split(".")[1]}.css`)
  expect(href).toMatch(/\.[0-9a-f]{12}\.css$/)
  const sheet = await page.request.get(href ?? "")
  expect(sheet.status()).toBe(200)
  expect(sheet.headers()["cache-control"]).toContain("immutable")
  expect(await sheet.text()).toContain("padding: 13px")
  const wrong = await page.request.get(`/wa-css/${id}.000000000000.css`)
  expect(wrong.status()).toBe(404)

  await expect(text).toHaveCSS("padding-top", "13px")
  await expect(text).toHaveCSS("color", "oklch(0.55 0.2 260)")
})
