import { describe, test } from "@e2e-dev/web"
import { expect } from "e2e"

// Appearance > Widgets: her widget alanı bir blok listesi (docs/06 §6.3, docs/07). Faz 2'de skip kaldırılır.
const PENDING = "Faz 2: /wa-admin/appearance/widgets henüz yok"

describe("Widget alanları", { tags: ["admin", "widgets"] }, () => {
  test("Sidebar alanına Paragraph bloğu eklenir ve kaydedilir", {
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

  test("blok Inactive widgets alanına taşınır", { session: "admin", skip: PENDING }, async ({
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
