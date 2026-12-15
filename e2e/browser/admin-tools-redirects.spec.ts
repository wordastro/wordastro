import { expect, test } from "./admin-session.ts"

// Tools → Redirections and the 404 monitor (docs/11 seo): rules made in the admin change what
// the public site resolves, count hits, and a logged miss can become a rule in one click.
test("manages redirects and turns a 404 into a rule", async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const missing = `/lost-burrow-${Date.now()}/`

  await page.goto("/wa-admin/tools/redirects")
  const form = page.locator("#rule-form")
  const add = async (source: string, target: string, match: string, code: string) => {
    await form.locator('input[name="source"]').fill(source)
    await form.locator('input[name="target"]').fill(target)
    await form.locator('select[name="match"]').selectOption(match)
    await form.locator('select[name="code"]').selectOption(code)
    await form.getByRole("button", { name: "Add redirect" }).click()
    await expect(page.getByText("Redirect created.")).toBeVisible()
  }

  await add("/old-garden/", "/hello-world/", "exact", "301")
  await add("^/garden/(\\d+)$", "/hello-world/?n=$1", "regex", "302")
  await add("/vanished/", "", "exact", "410")
  await expect(page.locator("[data-redirect-row]")).toHaveCount(3)

  const exported = await page.request.get("/wa-admin/tools/redirects?export=csv")
  expect(exported.status()).toBe(200)
  const csvBody = await exported.text()
  expect(csvBody).toContain("source,target,code,match,category,enabled,hits")
  expect(csvBody).toContain('"/old-garden/"')

  const exact = await page.request.get("/old-garden/", { maxRedirects: 0, headers })
  expect(exact.status()).toBe(301)
  expect(exact.headers().location).toContain("/hello-world/")
  const regex = await page.request.get("/garden/42", { maxRedirects: 0, headers })
  expect(regex.status()).toBe(302)
  expect(regex.headers().location).toContain("/hello-world/?n=42")
  const gone = await page.request.get("/vanished/", { maxRedirects: 0, headers })
  expect(gone.status()).toBe(410)

  const list = await page.request.get("/wa-api/redirects", { headers })
  const rules = (await list.json()).data as { source: string; hits: number }[]
  expect(rules.find((rule) => rule.source === "/old-garden/")?.hits).toBe(1)
  expect(rules.find((rule) => rule.source === "^/garden/(\\d+)$")?.hits).toBe(1)

  await page.locator("[data-redirect-import] summary").click()
  await page.locator('[data-redirect-import] input[name="file"]').setInputFiles({
    name: "redirects.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("source,target,code\n/imported-old/,/hello-world/,301\n"),
  })
  await page
    .locator("[data-redirect-import]")
    .getByRole("button", { name: "Import", exact: true })
    .click()
  await expect(page.getByText(/Imported redirects: 1 created/)).toBeVisible()
  const imported = await page.request.get("/imported-old/", { maxRedirects: 0, headers })
  expect(imported.status()).toBe(301)

  const vanished = page.locator('[data-redirect-row][data-source="/vanished/"]')
  await vanished.locator('input[name="ids"]').check()
  await page.getByLabel("Bulk action", { exact: true }).selectOption("deactivate")
  await page.getByRole("button", { name: "Apply to selected" }).click()
  await expect(page.getByText("Redirects deactivated: 1.")).toBeVisible()
  const deactivated = page.locator('[data-redirect-row][data-source="/vanished/"]')
  await expect(deactivated.getByRole("button", { name: "Activate" })).toBeVisible()
  await deactivated.locator('input[name="ids"]').check()
  await page.getByLabel("Bulk action", { exact: true }).selectOption("delete")
  await page.getByRole("button", { name: "Apply to selected" }).click()
  await expect(page.getByText("Redirects deleted: 1.")).toBeVisible()
  await expect(page.locator('[data-redirect-row][data-source="/vanished/"]')).toHaveCount(0)

  // A miss is logged and the monitor prefills a rule for it.
  const missed = await page.request.get(missing, { maxRedirects: 0, headers })
  expect(missed.status()).toBe(404)
  await page.goto("/wa-admin/tools/redirects?tab=404")
  const row = page.locator("[data-404-row]").filter({ hasText: missing })
  await expect(row).toContainText("1")
  await row.getByRole("link", { name: "Create redirect" }).click()
  await expect(page.locator('#rule-form input[name="source"]')).toHaveValue(missing)
  await page.locator('#rule-form input[name="target"]').fill("/")
  await page.locator("#rule-form").getByRole("button", { name: "Add redirect" }).click()
  await expect(page.getByText("Redirect created.")).toBeVisible()
  await page.goto(missing)
  await expect(page).toHaveURL(`${origin}/`)

  // Toggling a rule off makes the source a miss again; deleting removes the row.
  await page.goto("/wa-admin/tools/redirects")
  const rowFor = page.locator('[data-redirect-row][data-source="/old-garden/"]')
  await rowFor.getByRole("button", { name: "Deactivate" }).click()
  await expect(page.getByText("Redirect updated.")).toBeVisible()
  expect((await page.request.get("/old-garden/", { maxRedirects: 0, headers })).status()).toBe(404)
  const updated = page.locator('[data-redirect-row][data-source="/old-garden/"]')
  await updated.getByRole("button", { name: "Delete" }).click()
  await expect(page.getByText("Redirect deleted.")).toBeVisible()
  await expect(page.locator('[data-redirect-row][data-source="/old-garden/"]')).toHaveCount(0)
})
