import { expect, test } from "@playwright/test"

// Users end to end: add an author (generated password), find them under the Author tab, change
// the role to Editor, edit the name, delete them with their post attributed to the admin; then
// Profile: change the display name and create, see once and revoke an application password.
// The first admin may already exist (another spec ran first); its password is never changed.
const EMAIL = "first@example.com"
const PASSWORD = "correct-horse-battery"

test("manages users and the own profile", async ({ page, request }, testInfo) => {
  test.setTimeout(150_000)
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))
  const stamp = Date.now()
  const username = `author${stamp}`
  const email = `${username}@example.com`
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
  const me = await (await page.request.get("/wa-api/me")).json()
  const adminId = me.data.user.id as string

  // Add an author with a generated password.
  await page.goto("/wa-admin/users/new")
  await page.getByLabel("Username (required)").fill(username)
  await page.getByLabel("Email (required)").fill(email)
  await page.getByLabel("First Name").fill("Ada")
  await page.getByRole("button", { name: "Generate password" }).click()
  const password = await page.getByLabel("Password", { exact: true }).inputValue()
  expect(password.length).toBe(24)
  await page.getByLabel("Role").selectOption("author")
  await page.getByRole("button", { name: "Add New User" }).click()
  await expect(page.getByText("New user created.")).toBeVisible()

  // The author writes a post from their own session (a separate cookie jar).
  const signedIn = await request.post("/wa-api/auth/sign-in/email", {
    headers,
    data: { email, password },
  })
  expect(signedIn.status()).toBe(200)
  const post = await request.post("/wa-api/entries", {
    headers,
    data: { collection: "posts", title: `By ${username}` },
  })
  expect(post.status()).toBe(201)
  const postId = (await post.json()).data.id as string

  // Author tab, then Change role to Editor.
  await page
    .getByRole("navigation", { name: "Filter by role" })
    .getByRole("link", { name: /^Author/ })
    .click()
  const row = page.locator(`tr[data-user="${username}"]`)
  await expect(row).toBeVisible()
  await row.getByLabel(`Select ${username}`).check()
  await page.getByLabel("Change role to…").selectOption("editor")
  await page.getByRole("button", { name: "Change", exact: true }).click()
  await expect(page.getByText("Changed roles.")).toBeVisible()
  await page.goto("/wa-admin/users?role=editor")
  await expect(row.locator("[data-role]")).toHaveText("Editor")

  // Edit their name.
  await row.getByRole("link", { name: "Edit" }).click()
  await page.getByLabel("Last Name").fill("Lovelace")
  await page.getByRole("button", { name: "Update User" }).click()
  await expect(page.getByText("User updated.")).toBeVisible()
  await page.goto("/wa-admin/users?role=editor")
  await expect(row).toContainText("Ada Lovelace")

  // Delete, attributing the post to the admin.
  await row.getByRole("link", { name: "Delete" }).click()
  await expect(page.getByRole("heading", { name: "Delete Users" })).toBeVisible()
  // The heir list is searchable, so the admin is found on any site size.
  await page.getByLabel("Search users to attribute the content to").fill(EMAIL)
  await page.getByRole("button", { name: "Search Users" }).click()
  await expect(page).toHaveURL(/[?&]q=/)
  await page.getByLabel("Attribute all content to:").selectOption(adminId)
  await page.getByRole("button", { name: "Confirm Deletion" }).click()
  await expect(page.getByText("User deleted.")).toBeVisible()
  await expect(row).toHaveCount(0)
  const moved = await (await page.request.get(`/wa-api/entries/${postId}`)).json()
  expect(moved.data.authorId).toBe(adminId)

  // Profile: display name from a new nickname.
  const nickname = `Captain ${stamp}`
  await page.goto("/wa-admin/profile")
  await page.getByLabel("Nickname").fill(nickname)
  await page.getByRole("button", { name: "Update Profile" }).click()
  await expect(page.getByText("Profile updated.")).toBeVisible()
  await page.getByLabel("Display name publicly as").selectOption(nickname)
  await page.getByRole("button", { name: "Update Profile" }).click()
  await expect(page.getByText("Profile updated.")).toBeVisible()
  await page.reload()
  await expect(page.getByLabel("Display name publicly as")).toHaveValue(nickname)

  // Application password: shown once, listed, revoked.
  const appName = `CLI ${stamp}`
  await page.getByLabel("New Application Password Name").fill(appName)
  await page.getByLabel("Content", { exact: true }).check()
  await page.getByRole("button", { name: "Add New Application Password" }).click()
  await expect(page.getByLabel("New application password", { exact: true })).toHaveValue(/^wa_/)
  await page.goto("/wa-admin/profile")
  await expect(page.getByTestId("new-app-password")).toHaveCount(0)
  const token = page.locator(`tr[data-token-name="${appName}"]`)
  await expect(token).toContainText("Content")
  await token.getByRole("button", { name: `Revoke ${appName}` }).click()
  await expect(page.getByText("Application password revoked.")).toBeVisible()
  await expect(token).toHaveCount(0)

  expect(errors).toEqual([])
})
