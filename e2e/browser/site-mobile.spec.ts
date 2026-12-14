import { expect, test } from "./admin-session.ts"

// The sample home design at 390 px (docs/07 Responsive): the header navigation is a real menu
// from Menus with a Bejamas hamburger on mobile, service cards stack, and the desktop row returns
// at wide widths.
test("renders the primary menu, hamburger panel and stacked grid at 390 px", async ({
  page,
}, testInfo) => {
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const label = `Journal ${Date.now()}`
  const added = await page.request.post("/wa-api/menus/primary/items", {
    headers,
    data: { kind: "custom", url: "/journal/", label },
  })
  expect(added.status(), await added.text()).toBe(201)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")
  const design = page.locator("[data-wa-design]")
  await expect(design.locator("h1").first()).toBeVisible()

  const desktopNav = page.locator('[data-wa-nav="desktop"]')
  const mobileNav = page.locator('[data-wa-nav="mobile"]')
  await expect(desktopNav).toBeHidden()
  await expect(mobileNav).toBeVisible()
  const trigger = mobileNav.getByRole("button", { name: "Main Menu" })
  await expect(trigger).toBeVisible()
  await expect(mobileNav.getByRole("link", { name: "Story" })).toBeHidden()

  await trigger.click()
  await expect(trigger).toHaveAttribute("aria-expanded", "true")
  const story = mobileNav.getByRole("link", { name: "Story" })
  await expect(story).toBeVisible()
  await expect(story).toHaveAttribute("href", "/story/")
  await expect(mobileNav.getByRole("link", { name: label })).toHaveAttribute("href", "/journal/")

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(1)

  const figures = page.locator("[data-wa-design] figure img")
  const first = await figures.nth(0).boundingBox()
  const second = await figures.nth(1).boundingBox()
  expect(first).not.toBeNull()
  expect(second).not.toBeNull()
  expect(second?.y ?? 0).toBeGreaterThan((first?.y ?? 0) + (first?.height ?? 0) - 1)

  await page.setViewportSize({ width: 1280, height: 900 })
  await expect(desktopNav).toBeVisible()
  await expect(mobileNav).toBeHidden()
  await expect(desktopNav.getByRole("link", { name: label })).toHaveAttribute("href", "/journal/")
  const desktopFirst = await figures.nth(0).boundingBox()
  const desktopSecond = await figures.nth(1).boundingBox()
  expect(Math.abs((desktopSecond?.y ?? 0) - (desktopFirst?.y ?? 0))).toBeLessThan(2)
})
