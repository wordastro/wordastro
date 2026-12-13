import { writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { readMigrationFiles, renderMigrationsIndex } from "../src/migrations/generate.ts"

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const files = readMigrationFiles(join(packageRoot, "migrations"))
const target = join(packageRoot, "src", "migrations", "index.ts")
writeFileSync(target, renderMigrationsIndex(files))
console.log(`migrations index: ${files.length} file(s)`)
