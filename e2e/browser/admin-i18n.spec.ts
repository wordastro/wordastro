import { expect, test } from "@playwright/test"

// Admin language end to end: the profile language switches the admin shell, the menu and a list
// screen to Turkish with `<html lang="tr">`; switching back to Site Default restores English.
// The first admin may already exist (another spec ran first); its password is never changed.
// Turkish strings are written as escapes: repository text stays English (check:english).
const EMAIL = "first@example.com"
const PASSWORD = "correct-horse-battery"
const TR = {
  profileUpdated: "Profil g\u00fcncellendi.",
  dashboard: "Ba\u015flang\u0131\u00e7",
  posts: "Yaz\u0131lar",
  mainMenu: "Ana men\u00fc",
  searchPosts: "Yaz\u0131lar i\u00e7inde ara",
  title: "Ba\u015fl\u0131k",
  updateProfile: "Profili g\u00fcncelle",
  addNewPost: "Yeni Yaz\u0131 ekle",
  mediaLibrary: "Ortam kitapl\u0131\u011f\u0131",
  menus: "Men\u00fcler",
  createMenu: "Men\u00fc olu\u015ftur",
  enterMenuName: "Bir men\u00fc ad\u0131 girin.",
  siteHealth: "Site sa\u011fl\u0131\u011f\u0131",
}

test("switches the admin language from the profile", async ({ page, request }, testInfo) => {
  test.setTimeout(90_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }

  await request.post("/wa-api/auth/sign-up/email", {
    headers,
    data: { email: EMAIL, password: PASSWORD, name: "First User" },
  })
  await page.goto("/wa-admin/login")
  await page.getByLabel("Email Address").fill(EMAIL)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Log In" }).click()
  await expect(page).toHaveURL(/\/wa-admin$/)
  await expect(page.locator("html")).toHaveAttribute("lang", "en")

  try {
    // The profile save already answers in the new language.
    await page.goto("/wa-admin/profile")
    await page.locator("#locale").selectOption("tr")
    await page.getByRole("button", { name: "Update Profile" }).click()
    await expect(page.getByText(TR.profileUpdated)).toBeVisible()
    await expect(page.locator("html")).toHaveAttribute("lang", "tr")
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr")

    // Menu and a list screen in Turkish.
    await page.goto("/wa-admin/posts")
    await expect(page.locator("html")).toHaveAttribute("lang", "tr")
    const menu = page.getByRole("navigation", { name: TR.mainMenu })
    await expect(menu.getByRole("link", { name: TR.dashboard })).toBeVisible()
    await expect(menu.getByRole("link", { name: TR.posts, exact: true })).toBeVisible()
    await expect(page.getByRole("heading", { level: 1, name: TR.posts })).toBeVisible()
    await expect(page.getByRole("button", { name: TR.searchPosts })).toBeVisible()
    await expect(page.getByRole("columnheader", { name: TR.title })).toBeVisible()

    // The remaining screens: editor, media, menus (with a server-side error) and Site Health.
    await page.goto("/wa-admin/posts/new")
    await expect(page.getByRole("heading", { level: 1, name: TR.addNewPost })).toBeVisible()
    await page.goto("/wa-admin/media")
    await expect(page.getByRole("heading", { level: 1, name: TR.mediaLibrary })).toBeVisible()
    await page.goto("/wa-admin/nav-menus?menu=new")
    await expect(page.getByRole("heading", { level: 1, name: TR.menus })).toBeVisible()
    await page.getByRole("button", { name: TR.createMenu }).click()
    await expect(page.getByText(TR.enterMenuName)).toBeVisible()
    await page.goto("/wa-admin/tools/site-health")
    await expect(page.getByRole("heading", { level: 1, name: TR.siteHealth })).toBeVisible()

    // Back to English through the profile screen.
    await page.goto("/wa-admin/profile")
    await page.locator("#locale").selectOption("")
    await page.getByRole("button", { name: TR.updateProfile }).click()
    await expect(page.getByText("Profile updated.")).toBeVisible()
    await expect(page.locator("html")).toHaveAttribute("lang", "en")
    await page.goto("/wa-admin/posts")
    await expect(page.getByRole("heading", { level: 1, name: "Posts" })).toBeVisible()
  } finally {
    // Other specs expect English even when an assertion above failed.
    await page.request.patch("/wa-api/me/profile", { headers, data: { locale: "" } })
  }
})
