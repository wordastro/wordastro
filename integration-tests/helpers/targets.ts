// Hedef seçici: aynı test gövdesi gerçek SQLite (node:sqlite) ve D1 (Miniflare) üzerinde koşar.
// Seçim: WA_TEST_TARGETS=sqlite,d1 (varsayılan ikisi). Hedef kurulamazsa (ör. miniflare yok)
// o hedefin testleri atlanır, kırılmaz. Drizzle gelince `Target` bir Drizzle istemcisi de taşır.
import { describe } from "vitest"
import { tempSqlite } from "./db"

export type Row = Record<string, unknown>

/** İki motorun ortak, en küçük yüzü. */
export interface TestDb {
  exec(sql: string): Promise<void>
  all(sql: string, params?: unknown[]): Promise<Row[]>
  close(): Promise<void>
}

export type TargetName = "sqlite" | "d1"

const factories: Record<TargetName, () => Promise<TestDb>> = {
  sqlite: async () => tempSqlite(),
  d1: async () => {
    // shortcut: miniflare devDependency değil; Faz 0'da `bun add -d miniflare` ile kurulunca D1 hedefi açılır.
    const { Miniflare } = await import(/* @vite-ignore */ "miniflare" as string)
    const mf = new Miniflare({
      modules: true,
      script: "export default { fetch() { return new Response(null) } }",
      d1Databases: ["DB"],
    })
    const d1 = await mf.getD1Database("DB")
    return {
      exec: async (sql) => {
        await d1.exec(sql.replace(/\s*\n\s*/g, " "))
      },
      all: async (sql, params = []) =>
        (
          await d1
            .prepare(sql)
            .bind(...params)
            .all()
        ).results as Row[],
      close: () => mf.dispose(),
    }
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

/** Her seçili hedefte bir `describe`; `open()` her çağrıda taze, boş bir veritabanı verir. */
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
