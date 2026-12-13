import { test } from "@e2e-dev/web"
import { expect } from "e2e"

// The application (apps/web) does not exist yet: this test cannot pass until `bun run dev` works in Phase 0.
// It is expected to be green at the Phase 0 exit (docs/19-test-stratejisi.md, phase gates).
test("admin login page opens", { tags: ["smoke"] }, async ({ app, screen, browser }) => {
  await app.open("/wa-admin/login")
  await expect(browser).toHaveURL("/wa-admin/login")
  await expect(screen.getByRole("button", "Log In")).toBeVisible()
})
