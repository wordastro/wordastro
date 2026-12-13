import { describe, test } from "@e2e-dev/web"
import { expect } from "e2e"

// Custom Fields plugin: creating a field group (docs/11-core-eklentiler/custom-fields.md §2).
// The skip is removed when Phase 4 (Custom Fields) lands.
const PENDING = "Phase 4: the Custom Fields plugin does not exist yet"

describe("Field groups", { tags: ["admin", "custom-fields"] }, () => {
  test("creates a new field group attached to posts", { session: "admin", skip: PENDING }, async ({
    app,
    agent,
    screen,
  }) => {
    await app.open("/wa-admin/custom-fields/field-groups/new")
    await screen.getByLabel("Title").fill("Product info")
    await agent.act("add a {type} field labelled {label}", {
      params: { type: "Text", label: "SKU" },
    })
    await agent.act("set the location rule to show this group when Post Type is equal to {type}", {
      params: { type: "Post" },
    })
    await screen.getByRole("button", "Save Changes").tap()
    await expect(screen.getByRole("status")).toContainText("saved")
  })

  test("the new group appears in the list", { session: "admin", skip: PENDING }, async ({
    app,
    screen,
  }) => {
    await app.open("/wa-admin/custom-fields/field-groups")
    const row = screen.getByRole("row", /Product info/)
    await expect(row).toBeVisible()
    await expect(row).toContainText("group_")
    await expect(row).toContainText("Post")
  })
})
