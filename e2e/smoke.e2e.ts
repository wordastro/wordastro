import { test } from "@e2e-dev/web"
import { expect } from "e2e"

// Uygulama (apps/web) henüz yok: bu test Faz 0'da `bun run dev` çalışana kadar geçemez.
// Faz 0 çıkışında yeşil olması beklenir (docs/19-test-stratejisi.md §Faz kapıları).
test("admin giriş sayfası açılır", { tags: ["smoke"] }, async ({ app, screen, browser }) => {
  await app.open("/wa-admin/login")
  await expect(browser).toHaveURL("/wa-admin/login")
  await expect(screen.getByRole("button", "Log In")).toBeVisible()
})
