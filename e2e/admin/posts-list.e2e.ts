import { describe, test } from "@e2e-dev/web"
import { expect } from "e2e"

// <WaListTable> üzerinden Posts listesi (docs/06 §3.1). Faz 2'de skip kaldırılır.
const PENDING = "Faz 2: /wa-admin/posts henüz yok"

describe("Posts listesi", { tags: ["admin", "list"] }, () => {
  test("sütunlar ve durum sekmeleri görünür", { session: "admin", skip: PENDING }, async ({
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

  test("arama sonucu listeyi daraltır", { session: "admin", skip: PENDING }, async ({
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

  test("Quick Edit ile başlık değişir", { session: "admin", skip: PENDING }, async ({
    app,
    agent,
    screen,
  }) => {
    await app.open("/wa-admin/posts")
    await agent.act("open Quick Edit for the post {title}", { params: { title: "Hello world!" } })
    await screen.getByLabel("Title").fill("Merhaba dünya")
    await screen.getByRole("button", "Update").tap()
    await expect(screen.getByRole("link", "Merhaba dünya")).toBeVisible()
  })
})
