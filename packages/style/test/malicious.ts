import { readFileSync } from "node:fs"

/** Lines of css-injection.txt without comments: inputs that must never reach CSS output. */
export const MALICIOUS = readFileSync(new URL("./css-injection.txt", import.meta.url), "utf8")
  .split("\n")
  .filter((line) => line && !line.startsWith("#"))
