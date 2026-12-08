import { describe, test } from "@e2e-dev/web"
import { expect } from "e2e"

// Custom Fields eklentisi: alan grubu oluşturma (docs/11-core-eklentiler/custom-fields.md §2).
// Faz 4 (Custom Fields) bitince skip kaldırılır.
const PENDING = "Faz 4: Custom Fields eklentisi henüz yok"

describe("Alan grupları", { tags: ["admin", "custom-fields"] }, () => {
  test("yazılara bağlı yeni alan grubu oluşturulur", { session: "admin", skip: PENDING }, async ({
    app,
    agent,
    screen,
  }) => {
    await app.open("/wa-admin/custom-fields/field-groups/new")
    await screen.getByLabel("Title").fill("Ürün bilgisi")
    await agent.act("add a {type} field labelled {label}", {
      params: { type: "Text", label: "SKU" },
    })
    await agent.act("set the location rule to show this group when Post Type is equal to {type}", {
      params: { type: "Post" },
    })
    await screen.getByRole("button", "Save Changes").tap()
    await expect(screen.getByRole("status")).toContainText("saved")
  })

  test("yeni grup listede görünür", { session: "admin", skip: PENDING }, async ({
    app,
    screen,
  }) => {
    await app.open("/wa-admin/custom-fields/field-groups")
    const row = screen.getByRole("row", /Ürün bilgisi/)
    await expect(row).toBeVisible()
    await expect(row).toContainText("group_")
    await expect(row).toContainText("Post")
  })
})
