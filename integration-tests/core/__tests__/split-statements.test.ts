import { splitStatements } from "@wa/db"
import { describe, expect, it } from "vitest"

describe("splitStatements", () => {
  it("keeps a trigger body with inner semicolons as one statement", () => {
    const sql = [
      "CREATE TABLE t (id TEXT);",
      "CREATE TRIGGER t_ai AFTER INSERT ON t BEGIN",
      "  INSERT INTO log VALUES (new.id);",
      "  UPDATE log SET n = CASE WHEN n IS NULL THEN 1 ELSE n + 1 END;",
      "END;",
      "CREATE INDEX t_idx ON t (id);",
    ].join("\n")
    const statements = splitStatements(sql)
    expect(statements).toHaveLength(3)
    expect(statements[1]).toMatch(/^CREATE TRIGGER[\s\S]*END$/)
    expect(statements[2]).toBe("CREATE INDEX t_idx ON t (id)")
  })

  it("keeps -- inside string literals and strips real comments", () => {
    const sql =
      "-- header\nINSERT INTO t VALUES ('a -- b;\n-- c'); -- trailing\n/* block; */ SELECT 1;"
    expect(splitStatements(sql)).toEqual(["INSERT INTO t VALUES ('a -- b;\n-- c')", "SELECT 1"])
  })

  it("honors drizzle-kit statement-breakpoint markers", () => {
    const sql =
      "CREATE TABLE a (id TEXT);\n--> statement-breakpoint\nCREATE INDEX a_idx ON a (id);--> statement-breakpoint\nCREATE TABLE b (id TEXT);"
    expect(splitStatements(sql)).toEqual([
      "CREATE TABLE a (id TEXT)",
      "CREATE INDEX a_idx ON a (id)",
      "CREATE TABLE b (id TEXT)",
    ])
  })
})
