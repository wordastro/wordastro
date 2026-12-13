import { afterEach, expect, it } from "vitest"
import {
  call,
  describeEachTarget,
  json,
  openAuthApp,
  PASSWORD,
  signUp,
  type TestDb,
} from "../../helpers"

await describeEachTarget("users race", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("lets only one of two parallel adds claim a username", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const add = (email: string) =>
      call(app, "/wa-api/users", {
        cookie: admin,
        body: { username: "twin", email, password: PASSWORD, role: "author" },
      })
    const responses = await Promise.all([add("one@example.com"), add("two@example.com")])
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409])
    const loser = responses.find((response) => response.status === 409)
    const body = await json<{ error: { code: string } }>(loser as Response)
    expect(body.error.code).toBe("USERNAME_TAKEN")
  })
})
