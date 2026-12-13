import { migrate } from "@wa/db"
import { afterEach, expect, it } from "vitest"
import { settleFirstUser } from "../../../packages/core/src/auth/new-users.ts"
import { describeEachTarget, insertRows, type TestDb, testPlatform } from "../../helpers"

const CANDIDATE = "wa:first-user-candidate"
const now = new Date().toISOString()

function candidate(id: string) {
  return {
    id,
    name: id,
    email: `${id}@example.com`,
    email_verified: 0,
    created_at: now,
    updated_at: now,
    role: CANDIDATE,
    disabled: 0,
  }
}

// Both candidates already passed the "no users yet" check: the promotion itself must pick one.
await describeEachTarget("first administrator promotion", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("promotes exactly one of several concurrent candidates and removes the rest", async () => {
    db = await open()
    await migrate(db.database)
    const ids = ["a", "b", "c", "d"]
    await insertRows(db, "user", ids.map(candidate))
    const { platform } = testPlatform(db)

    const results = await Promise.allSettled(
      ids.map((id) => settleFirstUser(platform, id, CANDIDATE)),
    )
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1)
    const rows = await db.all("SELECT role FROM user")
    expect(rows).toEqual([{ role: "administrator" }])
  })

  it("keeps the losing candidates with the default role when registration is open", async () => {
    db = await open()
    await migrate(db.database)
    await insertRows(db, "options", [
      { key: "site:users_can_register", value: "true", autoload: 1 },
      { key: "site:default_role", value: JSON.stringify("editor"), autoload: 1 },
    ])
    const ids = ["a", "b", "c"]
    await insertRows(db, "user", ids.map(candidate))
    const { platform } = testPlatform(db)

    await Promise.all(ids.map((id) => settleFirstUser(platform, id, CANDIDATE)))
    const roles = (await db.all("SELECT role FROM user ORDER BY role")).map((row) => row.role)
    expect(roles).toEqual(["administrator", "editor", "editor"])
  })
})
