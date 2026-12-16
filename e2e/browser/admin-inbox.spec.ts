import { expect, test } from "./admin-session.ts"

// Settings → Inbox: pending changesets can be merged from the screen, the success notice shows,
// and the empty state appears once nothing is pending.
test("merges a pending changeset from the Inbox", async ({ page }, testInfo) => {
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }

  await page.goto("/wa-admin/settings/inbox")
  await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible()
  await expect(page.getByText("No pending changes.")).toBeVisible()

  const proposed = await page.request.post("/wa-api/changesets", {
    headers,
    data: {
      kind: "definition",
      payload: {
        id: "contact-form",
        name: "Contact Form",
        version: 1,
        collections: {
          entries: {
            fields: [
              { name: "name", type: "text", required: true },
              { name: "message", type: "textarea", required: true },
            ],
          },
        },
        actions: { submit: { public: true, steps: [{ validate: "entries" }] } },
      },
    },
  })
  expect(proposed.status(), await proposed.text()).toBe(201)
  const { changeset } = (await proposed.json()).data as { changeset: { id: string } }

  await page.goto("/wa-admin/settings/inbox")
  const card = page.locator(`[data-changeset-card="${changeset.id}"]`)
  await expect(card).toBeVisible()
  await card.getByRole("button", { name: "Merge" }).click()
  await expect(page).toHaveURL(/\/wa-admin\/settings\/inbox\?updated=merge$/)
  await expect(page.getByText("Merged.", { exact: true })).toBeVisible()
  await expect(page.getByText("No pending changes.")).toBeVisible()
  await expect(page.locator("[data-changeset-status='pending']")).toHaveCount(0)
})
