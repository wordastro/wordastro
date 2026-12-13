import { describe, test } from "@e2e-dev/web"
import { expect } from "e2e"

// Posts list through <WaListTable> (docs/06 §3.1). The skip is removed in Phase 2.
const PENDING = "Phase 2: /wa-admin/posts does not exist yet"

describe("Posts list", { tags: ["admin", "list"] }, () => {
  test("columns and status tabs are visible", { session: "admin", skip: PENDING }, async ({
    app,
    screen,
  }) => {
    await app.open("/wa-admin/posts")
    await expect(screen.getByRole("heading", "Posts")).toBeVisible()
    for (const column of ["Title", "Author", "Categories", "Tags", "Comments", "Date"]) {
      await expect(screen.getByRole("columnheader", column)).toBeVisible()
    }
    await expect(screen.getByRole("link", "All")).toBeVisible()
    await expect(screen.getByRole("link", "Drafts")).toBeVisible()
  })

  test("search narrows the list", { session: "admin", skip: PENDING }, async ({
    app,
    agent,
    screen,
    browser,
  }) => {
    await app.open("/wa-admin/posts")
    await agent.act("search posts for {term}", { params: { term: "Hello" } })
    await expect(browser).toHaveURL(/[?&]s=Hello/)
    await expect(screen.getByRole("link", "Hello world!")).toBeVisible()
  })

  test("Quick Edit changes the title", { session: "admin", skip: PENDING }, async ({
    app,
    agent,
    screen,
  }) => {
    await app.open("/wa-admin/posts")
    await agent.act("open Quick Edit for the post {title}", { params: { title: "Hello world!" } })
    await screen.getByLabel("Title").fill("Hello again")
    await screen.getByRole("button", "Update").tap()
    await expect(screen.getByRole("link", "Hello again")).toBeVisible()
  })
})
