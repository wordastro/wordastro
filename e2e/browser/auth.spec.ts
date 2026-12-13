import { type APIRequestContext, expect, test } from "@playwright/test"

// The whole auth journey runs inside one browser context: sign-up, session
// cookies, API tokens and CSRF. The database is empty per run; admin-shell.spec.ts
// runs first and may have created the first administrator already (docs/04 §2).
const EMAIL = "first@example.com"
const PASSWORD = "correct-horse-battery"

/** Mutating requests need the CSRF header and the page origin, as a browser sends them. */
function csrfHeaders(origin: string) {
  return { "X-WA-Request": "1", Origin: origin }
}

interface MeBody {
  success: boolean
  data: { user: { email: string }; role: string; via: string }
}

interface ErrorBody {
  success: boolean
  error: { code: string }
}

async function signUp(request: APIRequestContext, origin: string) {
  return request.post("/wa-api/auth/sign-up/email", {
    headers: csrfHeaders(origin),
    data: { email: EMAIL, password: PASSWORD, name: "First User" },
  })
}

test("signs up the first admin, manages an API token and opens the admin UI", async ({
  page,
}, testInfo) => {
  const request = page.request
  const origin = testInfo.project.use.baseURL
  if (typeof origin !== "string") throw new Error("the project needs a baseURL")

  // Sign-up (or sign-in when an earlier spec created the admin) keeps the session token
  // out of the JSON body.
  let signUpResponse = await signUp(request, origin)
  if (!signUpResponse.ok()) {
    signUpResponse = await request.post("/wa-api/auth/sign-in/email", {
      headers: csrfHeaders(origin),
      data: { email: EMAIL, password: PASSWORD },
    })
  }
  expect(signUpResponse.status()).toBe(200)
  expect(await signUpResponse.json()).not.toHaveProperty("token")

  // The cookie from sign-up authenticates /wa-api/me as the administrator.
  const me = await request.get("/wa-api/me")
  expect(me.status()).toBe(200)
  const meBody = (await me.json()) as MeBody
  expect(meBody.data.user.email).toBe(EMAIL)
  expect(meBody.data.role).toBe("administrator")
  expect(meBody.data.via).toBe("session")

  // Signing out clears the cookie, so /wa-api/me is anonymous again.
  const signOut = await request.post("/wa-api/auth/sign-out", {
    headers: csrfHeaders(origin),
    data: {},
  })
  expect(signOut.status()).toBe(200)
  expect((await request.get("/wa-api/me")).status()).toBe(401)

  // Signing back in restores the session.
  const signIn = await request.post("/wa-api/auth/sign-in/email", {
    headers: csrfHeaders(origin),
    data: { email: EMAIL, password: PASSWORD },
  })
  expect(signIn.status()).toBe(200)
  expect(await signIn.json()).not.toHaveProperty("token")
  expect((await request.get("/wa-api/me")).status()).toBe(200)

  // A session write without X-WA-Request is refused by CSRF protection.
  const csrfRejected = await request.post("/wa-api/api-tokens", {
    headers: { Origin: origin },
    data: { name: "no-header", scopes: ["full"], expiresInDays: null },
  })
  expect(csrfRejected.status()).toBe(403)
  expect(((await csrfRejected.json()) as ErrorBody).error.code).toBe("CSRF_REJECTED")

  // Create an API token and use it with a Bearer header.
  const created = await request.post("/wa-api/api-tokens", {
    headers: csrfHeaders(origin),
    data: { name: "e2e", scopes: ["full"], expiresInDays: null },
  })
  expect(created.status()).toBe(201)
  const createdBody = (await created.json()) as {
    data: { id: string; token: string }
  }
  const { id, token } = createdBody.data
  expect(token.startsWith("wa_")).toBe(true)

  const bearer = (value: string) => ({ Authorization: `Bearer ${value}` })
  const tokenMe = await request.get("/wa-api/me", { headers: bearer(token) })
  expect(tokenMe.status()).toBe(200)
  expect(((await tokenMe.json()) as MeBody).data.via).toBe("token")

  // Revoking deletes the token; the same Bearer header is now unauthenticated.
  // A JSON body keeps the node adapter from treating this as a cross-site form DELETE.
  const revoked = await request.delete(`/wa-api/api-tokens/${id}`, {
    headers: csrfHeaders(origin),
    data: {},
  })
  expect(revoked.status()).toBe(200)
  expect((await request.get("/wa-api/me", { headers: bearer(token) })).status()).toBe(401)

  // Leave the visible window on a real page for headed runs.
  await page.goto("/wa-admin/ui")
  await expect(page.getByRole("heading", { name: "WA UI components", level: 1 })).toBeVisible()
})
