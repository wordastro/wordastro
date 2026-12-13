import { describe, test } from "@e2e-dev/web"
import { expect } from "e2e"

// Appearance > Widgets: every widget area is a block list (docs/06 §6.3, docs/07). The skip is removed in Phase 2.
const PENDING = "Phase 2: /wa-admin/appearance/widgets does not exist yet"

describe("Widget areas", { tags: ["admin", "widgets"] }, () => {
  test("adds a Paragraph block to the Sidebar area and saves it", {
    session: "admin",
    skip: PENDING,
  }, async ({ app, agent, screen }) => {
    await app.open("/wa-admin/appearance/widgets")
    await agent.act("add a Paragraph block to the {area} widget area", {
      params: { area: "Sidebar" },
    })
    await agent.act("type {text} into the new paragraph", { params: { text: "Parity widget" } })
    await screen.getByRole("button", "Update").tap()
    await expect(screen.getByRole("status")).toContainText("updated")

    await app.open("/wa-admin/appearance/widgets")
    await expect(screen.getByText("Parity widget")).toBeVisible()
  })

  test("moves the block to Inactive widgets", { session: "admin", skip: PENDING }, async ({
    app,
    agent,
  }) => {
    await app.open("/wa-admin/appearance/widgets")
    await agent.act("move the {text} block to Inactive widgets", {
      params: { text: "Parity widget" },
    })
    await agent.assert(
      "the Parity widget block is listed under Inactive widgets, not under Sidebar",
    )
  })
})
