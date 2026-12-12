import { sql } from "drizzle-orm"
import { afterAll, describe, expect, it } from "vitest"
import { loadContractApps, skipLabel, use } from "../harness.ts"

const apps = await loadContractApps()

for (const app of apps) {
  const suite = app.platform ? describe : describe.skip
  suite(`Database [${app.name}]${skipLabel(app)}`, () => {
    afterAll(() => app.dispose())

    it("ham SQL ve Drizzle istemcisiyle okur/yazar", async () => {
      const { db } = use(app)
      await db.exec("DROP TABLE IF EXISTS contract_posts")
      await db.exec("CREATE TABLE contract_posts (id INTEGER PRIMARY KEY, title TEXT NOT NULL)")
      await db.client.run(sql`INSERT INTO contract_posts (title) VALUES (${"merhaba"})`)
      const rows = (await db.client.all(sql`SELECT title FROM contract_posts`)) as {
        title: string
      }[]
      expect(rows.map((row) => row.title)).toEqual(["merhaba"])
    })
  })
}
