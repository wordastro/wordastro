import { test } from "@e2e-dev/web"
import { credentials, expect } from "e2e"

// Admin testlerinin paylaştığı oturum. Hesap e2e.config.ts `credentials.admin`'den (WA_USER, WA_PASS).
// Uygulama gelene kadar bu oturuma bağlı testler `skip` ile işaretli (Faz 2).
test.setup(
  "admin olarak oturum aç",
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
