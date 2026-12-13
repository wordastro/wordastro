import { expect, test } from "@playwright/test"

// The health endpoint is the cheapest proof that the active profile boots and
// answers through the shared API envelope (docs/19 §1, "E2E").
test("GET /wa-api/health reports the active profile", async ({ request }, testInfo) => {
  const response = await request.get("/wa-api/health")
  expect(response.status()).toBe(200)

  const body = await response.json()
  expect(body.success).toBe(true)
  expect(body.data.status).toBe("ok")
  expect(body.data.profile).toBe(testInfo.project.name)
  expect(typeof body.data.features).toBe("object")
})

test("POST /wa-api/health answers a 405 envelope", async ({ request }) => {
  const response = await request.post("/wa-api/health")
  expect(response.status()).toBe(405)

  const body = await response.json()
  expect(body).toEqual({
    success: false,
    error: { code: "METHOD_NOT_ALLOWED", message: "Method not allowed" },
  })
})
