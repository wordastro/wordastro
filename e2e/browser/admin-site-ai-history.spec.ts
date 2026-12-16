import { expect, test } from "./admin-session.ts"

// Editor AI panel History and Forms & pages: saved agent conversations resume and continue with
// their conversationId, a workspace page attaches as pageId context, and design quick actions
// still work after leaving agent mode.
test("opens history, resumes an agent chat and returns to design quick actions", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const agentBodies: Array<Record<string, unknown>> = []
  const workspace = {
    definitions: [
      { id: "contact-form", name: "Contact form", version: 1, status: "draft", access: "member" },
    ],
    pages: [
      {
        id: "page-1",
        title: "Contact",
        slug: "contact",
        status: "published",
        forms: ["contact-form"],
        auth: false,
      },
    ],
  }
  await page.route(/\/wa-api\/ai\/conversations$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: [{ id: "c1", title: "Contact form chat", updatedAt: "2026-12-01T10:00:00.000Z" }],
      }),
    }),
  )
  await page.route(/\/wa-api\/ai\/conversations\/c1$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: {
          id: "c1",
          title: "Contact form chat",
          messages: [
            { role: "user", text: "Add a contact form", createdAt: "2026-12-01T10:00:00.000Z" },
            {
              role: "assistant",
              text: "I drafted it.",
              changesets: [
                { id: "cs-1", kind: "definition", target: "contact-form", status: "pending" },
              ],
              createdAt: "2026-12-01T10:00:01.000Z",
            },
          ],
        },
      }),
    }),
  )
  await page.route(/\/wa-api\/ai\/workspace$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: workspace }),
    }),
  )
  await page.route(/\/wa-api\/ai\/agent$/, (route) => {
    agentBodies.push(route.request().postDataJSON() as Record<string, unknown>)
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: {
          message: "Updated the contact page.",
          model: "mock",
          toolCalls: [],
          changesets: [],
          entries: [],
          conversationId: "c1",
        },
      }),
    })
  })

  await page.goto("/wa-admin/appearance/editor")
  await page.getByRole("button", { name: "AI assistant" }).click()
  const panel = page.locator('aside[aria-label="AI assistant"]')
  await expect(panel.getByRole("button", { name: "History" })).toBeEnabled()
  await panel.getByRole("button", { name: "History" }).click()
  await panel.getByRole("button", { name: /Contact form chat/ }).click()
  await expect(panel.getByText("I drafted it.")).toBeVisible()
  await expect(panel.getByText("Waiting for your approval")).toBeVisible()

  const prompt = panel.getByRole("textbox", { name: "Reply…" })
  await prompt.fill("Make it required")
  await panel.getByRole("button", { name: "Send" }).click()
  await expect(panel.getByText("Updated the contact page.")).toBeVisible()
  expect(agentBodies[0]?.conversationId).toBe("c1")
  expect(agentBodies[0]?.pageId).toBeUndefined()

  await panel.getByRole("button", { name: "Back" }).click()
  await panel.getByRole("button", { name: "Forms & pages" }).click()
  await expect(panel.getByText("Contact form", { exact: true }).first()).toBeVisible()
  await panel.getByRole("button", { name: "Select" }).click()
  await expect(panel.getByText("Editing: Contact")).toBeVisible()
  await prompt.fill("Add a phone field")
  await panel.getByRole("button", { name: "Send" }).click()
  await expect.poll(() => agentBodies.length).toBe(2)
  expect(agentBodies[1]?.pageId).toBe("page-1")

  await panel.getByRole("button", { name: "Back" }).click()
  await panel.getByRole("button", { name: "Customize colors" }).click()
  await expect(panel.getByText(/Choose a palette and the target/)).toBeVisible()
  expect(errors).toEqual([])
})
