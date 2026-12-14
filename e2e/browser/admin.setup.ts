import { expect, test as setup } from "@playwright/test"
import { adminStateFile } from "./admin-session.ts"

// Creates the first admin (or signs in when the server already has one) and saves the session.
setup("signs the admin in once", async ({ request }, testInfo) => {
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")
  const headers = { "X-WA-Request": "1", Origin: origin }
  const data = { email: "first@example.com", password: "correct-horse-battery" }
  const signUp = await request.post("/wa-api/auth/sign-up/email", {
    headers,
    data: { ...data, name: "First User" },
  })
  if (!signUp.ok()) {
    const signIn = await request.post("/wa-api/auth/sign-in/email", { headers, data })
    expect(signIn.status()).toBe(200)
  }
  await request.storageState({ path: adminStateFile(testInfo.project.name.replace(/^setup-/, "")) })
})
