import { expect, test } from "./admin-session.ts"

// Site editor screen tour (reference SE01–SE44): every Design and Appearance route renders its
// expected panel, preview and sidebar without page errors.
const SCREENS: { path: string; marker: string | RegExp }[] = [
  { path: "/wa-admin/appearance/editor", marker: "Customize the appearance" },
  { path: "/wa-admin/appearance/identity", marker: "Site title" },
  { path: "/wa-admin/appearance/styles", marker: "Browse styles" },
  { path: "/wa-admin/appearance/styles?section=browse", marker: "Default" },
  { path: "/wa-admin/appearance/styles?section=typography", marker: "Typesets" },
  { path: "/wa-admin/appearance/styles?section=colors", marker: "Palette" },
  { path: "/wa-admin/appearance/styles?section=background", marker: "Gradient" },
  { path: "/wa-admin/appearance/styles?section=shadows", marker: "Outlined" },
  { path: "/wa-admin/appearance/styles?section=layout", marker: "Dimensions" },
  { path: "/wa-admin/appearance/styles?section=blocks", marker: "Query Loop" },
  {
    path: "/wa-admin/appearance/styles?section=blocks&block=core%2Fparagraph",
    marker: "Style Variations",
  },
  { path: "/wa-admin/appearance/styles?preview=stylebook", marker: "Heading 1" },
  { path: "/wa-admin/appearance/pages", marker: "All Pages" },
  { path: "/wa-admin/appearance/navigation", marker: "curated collection" },
  { path: "/wa-admin/appearance/patterns", marker: "About Row" },
  { path: "/wa-admin/appearance/patterns?parts=all", marker: "All Template Parts" },
  { path: "/wa-admin/appearance/patterns?cat=Banners", marker: "Bold sections" },
  { path: "/wa-admin/appearance/templates", marker: "Add Template" },
  { path: "/wa-admin/appearance/themes", marker: "Twenty Five" },
  { path: "/wa-admin/appearance/fonts", marker: "Typesets" },
]

test("renders every site editor screen without page errors", async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1600, height: 920 })
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  for (const screen of SCREENS) {
    await page.goto(screen.path)
    await expect(page.getByText(screen.marker).first()).toBeVisible()
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
  }
  expect(errors).toEqual([])
})

test("maps legacy site editor query links to Design screens", async ({ page }) => {
  await page.goto("/wa-admin/site-editor?p=/styles&section=/typography")
  await expect(page).toHaveURL(/\/wa-admin\/appearance\/styles\?section=typography$/)
  await expect(page.getByText("Typesets")).toBeVisible()
  await page.goto("/wa-admin/appearance/editor?p=/page")
  await expect(page).toHaveURL(/\/wa-admin\/appearance\/pages$/)
  await expect(page.locator("[data-pages-sidebar]")).toBeVisible()
  await page.goto("/wa-admin/appearance/editor?p=/posts")
  await expect(page).toHaveURL(/\/wa-admin\/appearance\/posts$/)
})
