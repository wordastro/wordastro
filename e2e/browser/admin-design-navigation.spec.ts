import { expect, test } from "./admin-session.ts"

// Appearance → Navigation (site editor reference SE06): the menu tree sits in the dark storefront
// sidebar beside the live site preview.
test("shows navigation items inside the Design shell", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const label = `Route ${Date.now()}`
  const added = await request.post(`${origin}/wa-api/menus/primary/items`, {
    headers,
    data: { kind: "custom", url: "/route/", label },
  })
  expect(added.status(), await added.text()).toBe(201)
  const item = (await added.json()).data as { id?: string }
  try {
    await page.setViewportSize({ width: 1600, height: 920 })
    await page.goto("/wa-admin/appearance/navigation")
    await expect(page.locator("[data-navigation-sidebar]")).toBeVisible()
    await expect(page.getByRole("heading", { name: "Navigation", level: 1 })).toBeVisible()
    await expect(page.locator("iframe[data-navigation-preview]")).toBeVisible()
    await expect(page.getByRole("navigation", { name: "Navigation items" })).toContainText(label)
  } finally {
    if (item.id) {
      await request.delete(`${origin}/wa-api/menus/primary/items/${item.id}`, { headers })
    }
  }
})
