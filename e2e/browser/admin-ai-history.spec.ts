import { expect, test } from "./admin-session.ts"

// AI Builder feature chat: a saved conversation resumes from ?c=, the forms/pages panel selects a
// page as prompt context and the workspace refreshes after a reply.
test("resumes a conversation, selects a page and shows entry cards", async ({ page }) => {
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
        auth: true,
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
              entries: [
                { id: "page-1", title: "Contact", status: "published", collection: "pages" },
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
          entries: [{ id: "page-1", title: "Contact", status: "published", collection: "pages" }],
          conversationId: "c1",
        },
      }),
    })
  })

  await page.goto("/wa-admin/appearance/ai-builder?c=c1")
  await expect(page.getByText("I drafted it.")).toBeVisible()
  await expect(page.getByRole("link", { name: "Open in editor" })).toHaveAttribute(
    "href",
    "/wa-admin/pages/page-1",
  )
  await expect(page.getByRole("link", { name: "View page" })).toHaveAttribute("href", "/contact")

  await page.getByRole("button", { name: "Forms & pages" }).click()
  await expect(page.getByText("Contact form", { exact: true }).first()).toBeVisible()
  await expect(page.getByText("Members only")).toBeVisible()
  await expect(page.getByText("Sign-up/sign-in")).toBeVisible()
  await page.getByRole("button", { name: "Select" }).click()
  await expect(page.getByText("Editing: Contact")).toBeVisible()

  const prompt = page.getByRole("textbox", { name: "Reply…" })
  await prompt.fill("Change the heading")
  await page.getByRole("button", { name: "Send" }).click()
  await expect(page.getByText("Updated the contact page.")).toBeVisible()
  await expect.poll(() => agentBodies.length).toBe(1)
  expect(agentBodies[0]?.conversationId).toBe("c1")
  expect(agentBodies[0]?.pageId).toBe("page-1")
  expect(errors).toEqual([])
})

test("opens a recent chat from the start screen", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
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
            {
              role: "assistant",
              text: "Resumed reply.",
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
      body: JSON.stringify({
        success: true,
        data: { definitions: [], pages: [] },
      }),
    }),
  )
  await page.goto("/wa-admin/appearance/ai-builder")
  await page.getByRole("button", { name: "Add a feature" }).click()
  await expect(page.getByText("Recent chats")).toBeVisible()
  await page.getByRole("button", { name: "Contact form chat" }).click()
  await expect(page.getByText("Resumed reply.")).toBeVisible()
  expect(errors).toEqual([])
})
