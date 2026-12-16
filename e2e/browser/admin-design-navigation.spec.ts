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
    const tree = page.getByRole("navigation", { name: "Navigation items" })
    await expect(tree).toContainText(label)
    const itemLink = tree.getByRole("link", { name: label, exact: true })
    await itemLink.click()
    if (item.id) await expect(page).toHaveURL(new RegExp(`item=${item.id}`))
    await expect(itemLink).toHaveAttribute("aria-current", "page")
    const editLink = tree.getByRole("link", { name: `Edit ${label}` })
    await expect(editLink).toHaveAttribute("href", /\/wa-admin\/appearance\/navigation\?menu=/)
    await editLink.click()
    await expect(page.locator("[data-navigation-editor]")).toBeVisible()
    await expect(page.getByRole("heading", { name: "Add menu items" })).toBeVisible()
    await expect(page.locator("form[data-menu-form]")).toBeVisible()
    await expect(page.locator("#menu-name")).toBeVisible()
  } finally {
    if (item.id) {
      await request.delete(`${origin}/wa-api/menus/primary/items/${item.id}`, { headers })
    }
  }
})

test("creates a menu from the Navigation editor create form", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const menuName = `Navigation ${Date.now()}`
  let menuId: string | null = null
  try {
    await page.goto("/wa-admin/appearance/navigation?menu=new")
    await expect(page.locator("[data-navigation-editor]")).toBeVisible()
    await expect(page.getByRole("button", { name: "Create Menu" })).toBeVisible()
    await page.getByLabel("Menu Name").fill(menuName)
    await page.getByRole("button", { name: "Create Menu" }).click()
    await expect(page.locator("[data-navigation-editor]").getByRole("status").first()).toBeVisible()
    await expect(page.locator("form[data-menu-form]")).toBeVisible()
    await expect(page.locator("#menu-name")).toHaveValue(menuName)
    menuId = new URL(page.url()).searchParams.get("menu")
  } finally {
    if (menuId) {
      const removed = await request.delete(`${origin}/wa-api/menus/${menuId}`, {
        headers: { ...headers, "Content-Type": "application/json" },
        data: {},
      })
      const body = await removed.text()
      expect(removed.status(), body).toBe(200)
    }
  }
})
