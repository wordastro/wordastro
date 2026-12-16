import { expect, test } from "./admin-session.ts"

// AI Builder feature mode: the segmented switch, feature starters, and an agent reply with a
// pending definition changeset shown as an approval card linking to the Inbox.
test("adds a feature and shows the pending approval card", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.route(/\/wa-api\/ai\/agent$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: {
          message: "I drafted a contact form definition.",
          model: "mock",
          toolCalls: [],
          changesets: [
            { id: "cs-1", kind: "definition", target: "contact-form", status: "pending" },
          ],
        },
      }),
    }),
  )
  await page.goto("/wa-admin/appearance/ai-builder")
  await page.getByRole("button", { name: "Add a feature" }).click()
  const prompt = page.getByRole("textbox", { name: "What should your site do?" })
  await expect(prompt).toBeVisible()
  await page.getByRole("button", { name: "Add a contact form" }).click()
  await expect(prompt).toHaveValue("Add a contact form")
  await page.getByRole("button", { name: "Send" }).click()
  await expect(page.getByText("I drafted a contact form definition.")).toBeVisible()
  await expect(page.getByText("Waiting for your approval")).toBeVisible()
  await expect(page.getByRole("link", { name: "Review in Inbox" })).toHaveAttribute(
    "href",
    "/wa-admin/settings/inbox",
  )
  expect(errors).toEqual([])
})
