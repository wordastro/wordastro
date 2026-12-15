import { expect, test } from "./admin-session.ts"

// Appearance → Styles (docs/12 §5): saved tokens become CSS variables on public pages, and the
// reset action drops the overrides again.
test("saves site style tokens and resets them", async ({ page }) => {
  test.setTimeout(120_000)
  const fill = async () => {
    await page.goto("/wa-admin/appearance/styles")
    await page.locator('[data-style-token="background"]').fill("#faf7f0")
    await page.locator('[data-style-token="foreground"]').fill("#1f2937")
    await page.locator('[data-style-token="primary"]').fill("#7c3aed")
    await page.locator('[data-style-token="fontBody"]').fill("Georgia, serif")
    await page.locator('[data-style-token="radius"]').fill("0.75rem")
    await page.getByRole("button", { name: "Save Styles" }).click()
    await expect(page.getByText("Styles saved.")).toBeVisible()
  }
  try {
    await fill()
    await page.goto("/")
    const themeStyle = page.locator("style[data-wa-theme]")
    await expect(themeStyle).toHaveCount(1)
    expect(await themeStyle.innerHTML()).toContain("--background: #faf7f0")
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
  } finally {
    await page.goto("/wa-admin/appearance/styles")
    await page.getByRole("button", { name: "Reset to theme defaults" }).click()
    await expect(page.getByText("Styles reset.")).toBeVisible()
  }
  await page.goto("/")
  const after = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--color-surface").trim(),
  )
  expect(after).not.toBe("#faf7f0")
})
