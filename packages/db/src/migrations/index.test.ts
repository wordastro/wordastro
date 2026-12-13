import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { readMigrationFiles, renderMigrationsIndex } from "./generate.ts"
import { migrations } from "./index.ts"

describe("migrations index", () => {
  it("is in sync with the migrations folder", () => {
    const directory = fileURLToPath(new URL("../../migrations/", import.meta.url))
    const files = readMigrationFiles(directory)
    const current = readFileSync(new URL("./index.ts", import.meta.url), "utf8")
    expect(renderMigrationsIndex(files)).toBe(current)
    expect(migrations.map((migration) => migration.id)).toEqual(files.map((file) => file.id))
  })
})
