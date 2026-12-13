import { test } from "@e2e-dev/web"
import { credentials, expect } from "e2e"

// Session shared by the admin tests. The account comes from e2e.config.ts `credentials.admin` (WA_USER, WA_PASS).
// Tests that depend on this session stay `skip`ped until the application exists (Phase 2).
test.setup(
  "sign in as admin",
  { sessions: ["admin"] },
  async ({ app, screen, session, browser }) => {
    const admin = credentials.user("admin")
    await app.open("/wa-admin/login")
    await screen.getByLabel("Username or Email Address").fill(admin.username)
    await screen.getByLabel("Password").fill(admin.password)
    await screen.getByRole("button", "Log In").tap()
    await expect(browser).toHaveURL("/wa-admin/")
    await session.save("admin")
  },
)
