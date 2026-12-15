import { expect, test } from "./admin-session.ts"

// Appearance → Styles (docs/12 §5): the styles panel opens sections, saves tokens
// that become CSS variables on public pages, and resets them again.
test("saves site style tokens and resets them", async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto("/wa-admin/appearance/styles")
  await expect(page.locator("[data-design-sidebar]")).toBeVisible()
  await expect(page.getByRole("heading", { name: "Styles", level: 2 })).toBeVisible()
  await expect(page.getByRole("link", { name: "Typography", exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: "Colors", exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: "Blocks", exact: true })).toBeVisible()
  await expect(page.locator("iframe[data-style-preview]")).toBeVisible()

  await page.getByRole("link", { name: "Style Book" }).click()
  await expect(page).toHaveURL(/preview=stylebook/)
  const stylebook = page.locator("[data-stylebook]")
  await expect(stylebook).toBeVisible()
  await expect(stylebook.getByRole("heading", { name: "Heading 1" })).toBeVisible()
  await stylebook.getByRole("link", { name: "Close Style Book" }).click()
  await expect(page.locator("[data-stylebook]")).toHaveCount(0)
  await expect(page.getByRole("heading", { name: "Styles", level: 2 })).toBeVisible()

  try {
    await page.getByRole("link", { name: "Colors", exact: true }).click()
    await expect(page).toHaveURL(/\?section=colors/)
    await expect(page.getByText("Palette", { exact: true })).toBeVisible()
    await page.getByText("Edit palette", { exact: true }).click()
    const primaryPicker = page
      .locator("[data-color-field]")
      .filter({ has: page.locator('[data-style-token="primary"]') })
      .locator("[data-color-picker]")
    await expect(primaryPicker).toBeVisible()
    await primaryPicker.evaluate((node) => {
      const input = node as HTMLInputElement
      input.value = "#123456"
      input.dispatchEvent(new Event("input", { bubbles: true }))
    })
    await expect(page.locator('[data-style-token="primary"]')).toHaveValue("#123456")
    await page.locator('[data-style-token="background"]').fill("#faf7f0")
    await page.locator('[data-style-token="foreground"]').fill("#1f2937")
    await page.locator('[data-style-token="primary"]').fill("#7c3aed")
    await page.getByRole("button", { name: "Save Styles" }).click()
    await expect(page.getByText("Styles saved.")).toBeVisible()

    await page.getByRole("link", { name: "Back to Styles" }).click()
    await page.getByRole("link", { name: "Typography", exact: true }).click()
    await expect(page.locator('[data-font-size="Extra Extra Large"]')).toContainText("2.5rem")
    await page.locator("[data-typeset]").nth(1).click()
    await expect(page.locator('[data-style-token="fontBody"]')).toHaveValue("Georgia, serif")
    await page.locator('[data-style-token="fontBody"]').fill("Georgia, serif")
    await page.getByRole("button", { name: "Save Styles" }).click()
    await expect(page.getByText("Styles saved.")).toBeVisible()

    await page.getByRole("link", { name: "Back to Styles" }).click()
    await page.getByRole("link", { name: "Layout", exact: true }).click()
    await expect(page.getByRole("heading", { name: "Dimensions" })).toBeVisible()
    await page.locator('[data-style-token="contentWidth"]').fill("645px")
    await page.locator('[data-style-token="radius"]').fill("0.75rem")
    await page.getByRole("button", { name: "Save Styles" }).click()
    await expect(page.getByText("Styles saved.")).toBeVisible()

    await page.goto("/")
    const background = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--background").trim(),
    )
    expect(background).toBe("#faf7f0")
    const body = await page.evaluate(() => {
      const style = getComputedStyle(document.body)
      return { background: style.backgroundColor, color: style.color, font: style.fontFamily }
    })
    expect(body.background).toBe("rgb(250, 247, 240)")
    expect(body.color).toBe("rgb(31, 41, 55)")
    expect(body.font).toContain("Georgia")
    const radius = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--radius-wa").trim(),
    )
    expect(radius).toBe("0.75rem")
    const contentWidth = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--container-content").trim(),
    )
    expect(contentWidth).toBe("645px")
  } finally {
    await page.goto("/wa-admin/appearance/styles?section=colors")
    await page.getByRole("button", { name: "Reset to theme defaults" }).click()
    await expect(page.getByText("Styles reset.")).toBeVisible()
  }
  await page.goto("/")
  const after = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--background").trim(),
  )
  expect(after).not.toBe("#faf7f0")
})

test("applies a style variation from Browse styles and resets it", async ({ page }) => {
  test.setTimeout(120_000)
  try {
    await page.goto("/wa-admin/appearance/styles?section=browse")
    await expect(page.locator("[data-style-variation]")).toHaveCount(8)
    await expect(page.locator('[data-style-variation="slate"]')).toBeVisible()
    await page.locator('[data-style-variation="warm"]').click()
    await expect(page.getByText("Style variation applied.")).toBeVisible()
    await page.goto("/")
    const tokens = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement)
      return {
        primary: style.getPropertyValue("--primary").trim(),
        background: getComputedStyle(document.body).backgroundColor,
      }
    })
    expect(tokens.primary).toBe("#b45309")
    expect(tokens.background).toBe("rgb(250, 247, 240)")
  } finally {
    await page.goto("/wa-admin/appearance/styles?section=colors")
    await page.getByRole("button", { name: "Reset to theme defaults" }).click()
    await expect(page.getByText("Styles reset.")).toBeVisible()
  }
})

test("applies background image and gradient tokens", async ({ page }) => {
  test.setTimeout(120_000)
  try {
    await page.goto("/wa-admin/appearance/styles?section=background")
    await page.locator("summary").filter({ hasText: "Image" }).first().click()
    await page.getByRole("button", { name: "Choose from media library" }).click()
    const mediaDialog = page.getByRole("dialog", { name: "Choose background image" })
    await expect(mediaDialog).toBeVisible()
    await expect(mediaDialog.getByRole("searchbox", { name: "Search media" })).toBeVisible()
    await mediaDialog.getByRole("button", { name: "Close" }).click()
    await expect(mediaDialog).toBeHidden()
    await page.locator('[data-style-token="backgroundImage"]').fill("/samples/home-cover.webp")
    await page.getByRole("button", { name: "Save Styles" }).click()
    await expect(page.getByText("Styles saved.")).toBeVisible()
    await page.goto("/")
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toContain(
      "home-cover.webp",
    )

    await page.goto("/wa-admin/appearance/styles?section=background")
    await page.locator("summary").filter({ hasText: "Gradient" }).first().click()
    await page
      .locator('[data-style-token="backgroundGradient"]')
      .fill("linear-gradient(135deg, #faf7f0, #f3ece2)")
    await page.getByRole("button", { name: "Save Styles" }).click()
    await expect(page.getByText("Styles saved.")).toBeVisible()
    await page.goto("/")
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toContain(
      "linear-gradient",
    )
  } finally {
    await page.goto("/wa-admin/appearance/styles?section=colors")
    await page.getByRole("button", { name: "Reset to theme defaults" }).click()
    await expect(page.getByText("Styles reset.")).toBeVisible()
  }
})

test("browses block styles and saves a block-level typography override", async ({ page }) => {
  test.setTimeout(120_000)
  try {
    await page.goto("/wa-admin/appearance/styles?section=blocks")
    await expect(page.getByLabel("Search blocks")).toBeVisible()
    await page.getByLabel("Search blocks").fill("quote")
    await expect(page.locator("[data-block-row]").filter({ hasText: "Quote" })).toBeVisible()
    await expect(page.locator("[data-block-row]").filter({ hasText: "Paragraph" })).toBeHidden()
    await page.getByLabel("Search blocks").fill("")
    await page.getByRole("link", { name: "Paragraph", exact: true }).click()
    await expect(page.locator("[data-block-detail]")).toBeVisible()
    await page.getByRole("button", { name: "Display" }).click()
    await expect(page.locator('[data-block-field="fontSize"]')).toHaveValue("XXL")
    const blockPicker = page.locator("[data-block-color-picker]")
    await expect(blockPicker).toBeVisible()
    await blockPicker.evaluate((node) => {
      const input = node as HTMLInputElement
      input.value = "#334155"
      input.dispatchEvent(new Event("input", { bubbles: true }))
    })
    await expect(page.locator('[data-block-field="color"]')).toHaveValue("#334155")
    await page.locator('[data-block-field="color"]').fill("#b45309")
    await page.locator('[data-block-field="lineHeight"]').fill("1.7")
    await page.getByRole("button", { name: "Save Styles" }).click()
    await expect(page.getByText("Block styles saved.")).toBeVisible()

    await page.goto("/")
    const css = await page.locator("style[data-wa-theme]").textContent()
    expect(css).toContain('[data-wa-type="core/paragraph"]')
    expect(css).toContain("color:#b45309")
  } finally {
    await page.goto("/wa-admin/appearance/styles?section=blocks&block=core%2Fparagraph")
    await page.locator("[data-block-field]").evaluateAll((nodes) => {
      for (const node of nodes) (node as HTMLInputElement).value = ""
    })
    await page.getByRole("button", { name: "Save Styles" }).click()
    await expect(page.getByText("Block styles saved.")).toBeVisible()
  }
})

test("opens typography element details and saves element styles", async ({ page }) => {
  test.setTimeout(120_000)
  try {
    await page.goto("/wa-admin/appearance/styles?section=typography")
    await page.locator('[data-typography-element="headings"]').click()
    await expect(page).toHaveURL(/element=headings/)
    const detail = page.locator("[data-block-detail]")
    await expect(detail).toContainText("Headings")
    await expect(detail).toContainText("Manage the fonts and typography used on headings.")
    await expect(page.locator("[data-block-preview]")).toContainText("Heading")
    await page.locator('[data-block-field="font"]').selectOption("serif")
    await page.locator('[data-block-field="color"]').fill("#b45309")
    await page.getByRole("button", { name: "Save Styles" }).click()
    await expect(page.getByText("Block styles saved.")).toBeVisible()
    await page.goto("/")
    const css = await page.locator("style[data-wa-theme]").textContent()
    expect(css).toContain("h1,h2,h3,h4,h5,h6")
    expect(css).toContain("color:#b45309")
  } finally {
    await page.goto("/wa-admin/appearance/styles?section=typography&element=headings")
    await page.locator("[data-block-field]").evaluateAll((nodes) => {
      for (const node of nodes) (node as HTMLInputElement).value = ""
    })
    await page.getByRole("button", { name: "Save Styles" }).click()
    await expect(page.getByText("Block styles saved.")).toBeVisible()
  }
})
