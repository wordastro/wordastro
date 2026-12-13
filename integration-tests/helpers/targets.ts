// Target selector: the same test body runs on real SQLite (node:sqlite) and D1 (Miniflare).
// Selection: WA_TEST_TARGETS=sqlite,d1 (both by default). When a target cannot be set up (for example no miniflare)
// that target's tests are skipped instead of failing. Every target also carries the shared `Database` contract.

import type { Database } from "@wa/platform"
import { describe } from "vitest"
import { createTestDatabase, type RawTestDb } from "./database"
import { tempSqlite } from "./db"

export type Row = Record<string, unknown>

/** The smallest surface the two engines share. */
export interface TestDb extends RawTestDb {
  readonly database: Database
}

export type TargetName = "sqlite" | "d1"

function attach(raw: RawTestDb): TestDb {
  return { ...raw, database: createTestDatabase(raw) }
}

const factories: Record<TargetName, () => Promise<TestDb>> = {
  sqlite: async () => attach(tempSqlite()),
  d1: async () => {
    const { Miniflare } = await import(/* @vite-ignore */ "miniflare" as string)
    const mf = new Miniflare({
      modules: true,
      script: "export default { fetch() { return new Response(null) } }",
      d1Databases: ["DB"],
    })
    const d1 = await mf.getD1Database("DB")
    return attach({
      exec: async (sql) => {
        await d1.exec(sql.replace(/\s*\n\s*/g, " "))
      },
      execBatch: async (statements) => {
        await d1.batch(statements.map((statement) => d1.prepare(statement)))
      },
      batch: async (queries) =>
        (await d1.batch(queries.map(({ sql, params }) => d1.prepare(sql).bind(...params)))).map(
          (result: { results: Row[] }) => result.results,
        ),
      all: async (sql, params = []) =>
        (
          await d1
            .prepare(sql)
            .bind(...params)
            .all()
        ).results as Row[],
      close: () => mf.dispose(),
    })
  },
}

export function selectedTargets(env = process.env.WA_TEST_TARGETS): TargetName[] {
  const names = (env ?? "sqlite,d1").split(",").map((name) => name.trim())
  const unknown = names.filter((name) => !(name in factories))
  if (unknown.length) throw new Error(`WA_TEST_TARGETS: bilinmeyen hedef ${unknown.join(", ")}`)
  return names as TargetName[]
}

async function probe(name: TargetName): Promise<string | null> {
  try {
    await (await factories[name]()).close()
    return null
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

/** One `describe` per selected target; `open()` returns a fresh, empty database per call. */
export async function describeEachTarget(
  title: string,
  body: (open: () => Promise<TestDb>, target: TargetName) => void,
): Promise<void> {
  for (const name of selectedTargets()) {
    const missing = await probe(name)
    const suite = missing ? describe.skip : describe
    suite(`${title} [${name}]${missing ? ` (hedef yok: ${missing.split("\n")[0]})` : ""}`, () =>
      body(factories[name], name))
  }
}
