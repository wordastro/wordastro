import { expect, test } from "./admin-session.ts"

// core/form in Markdown: a page whose Markdown has a form directive for an approved definition
// renders the definition's fields as Bejamas controls with the submit button.
const definition = {
  id: "appointment-request",
  name: "Appointment request",
  version: 1,
  collections: {
    requests: {
      fields: [
        { name: "name", type: "text", required: true },
        { name: "email", type: "email", required: true },
        { name: "message", type: "textarea", required: true },
        { name: "topic", type: "select", options: ["General", "Follow-up"] },
        { name: "consent", type: "checkbox" },
      ],
    },
  },
  actions: {
    submit: {
      public: true,
      steps: [{ validate: "requests" }, { respond: { ok: true } }],
    },
  },
}

test("renders a core/form block from Markdown for an approved definition", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }

  const proposed = await request.post("/wa-api/definitions", { headers, data: definition })
  expect(proposed.status(), await proposed.text()).toBe(201)
  const draft = (await proposed.json()).data as { changeset?: { id: string; status?: string } }
  if (draft.changeset?.id && draft.changeset.status !== "merged") {
    const merged = await request.post(`/wa-api/changesets/${draft.changeset.id}/merge`, {
      headers,
      data: {},
    })
    expect(merged.status(), await merged.text()).toBe(200)
  }

  const slug = `appointment-form-${Date.now()}`
  const content = ':::wa{type="core/form" definition="appointment-request"}\n:::\n'
  const created = await request.post("/wa-api/entries", {
    headers,
    data: {
      collection: "posts",
      title: "Appointment form",
      slug,
      contentFormat: "markdown",
      content,
    },
  })
  expect(created.status(), await created.text()).toBe(201)
  const { id } = (await created.json()).data as { id: string }
  try {
    const published = await request.post(`/wa-api/entries/${id}/publish`, {
      headers,
      data: {},
    })
    expect(published.status(), await published.text()).toBe(200)

    await page.goto(`/${slug}/`)
    const form = page.locator(
      'form[action="/wa-api/definitions/appointment-request/actions/submit/form"]',
    )
    await expect(form).toBeVisible()
    await expect(form.locator('input[name="name"]')).toBeVisible()
    await expect(form.locator('input[type="email"][name="email"]')).toBeVisible()
    await expect(form.locator('textarea[name="message"]')).toBeVisible()
    await expect(form.locator('select[name="topic"]')).toBeVisible()
    await expect(form.locator('option[value="General"]')).toHaveCount(1)
    await expect(form.locator('input[type="checkbox"][name="consent"]')).toBeVisible()
    await expect(form.locator('input[name="_return"]')).toHaveValue(`/${slug}/`)
    await expect(form.getByRole("button", { name: "Submit" })).toBeVisible()
    await expect(page.locator(`#wa-form-appointment-request-ok`)).toHaveClass(/hidden/)
  } finally {
    await request.delete(`/wa-api/entries/${id}`, {
      headers: { ...headers, "Content-Type": "application/json" },
    })
    await request.delete(`/wa-api/entries/${id}?permanent=1`, {
      headers: { ...headers, "Content-Type": "application/json" },
    })
  }
})
