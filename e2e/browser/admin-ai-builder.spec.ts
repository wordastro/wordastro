import { expect, test } from "./admin-session.ts"

// AI Builder (Appearance > AI Builder): the start screen renders, a starter fills the prompt and,
// with no AI provider configured, sending it opens the chat with the notice instead of a reply.
// The admin session comes from admin.setup.ts.
test("shows the AI Builder start screen and the no-provider notice", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.goto("/wa-admin/appearance/ai-builder")
  await expect(
    page.getByRole("heading", { name: "Build your site in minutes with AI" }),
  ).toBeVisible()
  const prompt = page.getByRole("textbox", { name: "What's your site about?" })
  const send = page.getByRole("button", { name: "Send" })
  await expect(send).toBeDisabled()

  await page.getByRole("button", { name: "Create a bakery site" }).click()
  await expect(prompt).toHaveValue("Create a bakery site")
  await send.click()
  await expect(page.getByText("Create a bakery site")).toBeVisible()
  await expect(page.getByText("No AI provider configured.")).toBeVisible()
  expect(errors).toEqual([])
})
