#!/usr/bin/env node
// Self-test for check-admin-ui.mjs: against clean and deliberately broken fixtures.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { checkDirs, scanCss, scanText } from "./check-admin-ui.mjs"

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "__fixtures__/admin-ui")
const file = (name) => readFileSync(join(fixtures, name), "utf8")

assert.deepEqual(scanText(file("good/Page.svelte")), [], "no violations in a clean file")
assert.deepEqual(scanCss(file("good/global.css")), [], "variables and directives are allowed")

const badCss = scanCss(file("bad/extra.css"))
const hasCss = (text) => badCss.some((hit) => hit.reason.includes(text))
assert.ok(hasCss('raw CSS declaration "padding: 1rem"'), "a raw property declaration is caught")
assert.ok(hasCss('raw CSS declaration "color: red"'), "a raw declaration inside @utility is caught")
assert.ok(hasCss("@utility is not allowed"), "@utility is caught")

const bad = scanText(file("bad/Page.svelte"))
const has = (text) => bad.some((hit) => hit.reason.includes(text))
assert.ok(has('forbidden UI import "bits-ui"'), "bits-ui is caught")
assert.ok(has('forbidden UI import "flowbite-svelte"'), "flowbite-svelte is caught")
assert.ok(has('forbidden UI import "@skeletonlabs/skeleton"'), "a dynamic import is caught")
assert.ok(has('raw color value "#ff0055"'), "a raw hex value is caught")
assert.ok(has('raw color value "rgba("'), "a raw rgb value is caught")
assert.ok(has('arbitrary color class "bg-[#1e293b]"'), "bg-[#...] is caught")
assert.ok(has('arbitrary color class "text-[rgb(10,20,30)]"'), "text-[rgb(...)] is caught")
assert.ok(
  has('arbitrary color class "border-[color:var(--x)]"'),
  "a color: arbitrary value is caught",
)
assert.ok(!has('raw color value "#1e293b"'), "a hex inside an arbitrary class is not counted twice")
assert.ok(has("style= attribute"), "style= is caught")
assert.ok(has("<style> block"), "<style> is caught")
for (const name of ["ml-2", "pr-4", "text-left", "border-l", "rounded-r-md", "-left-1", "pl-2"]) {
  assert.ok(has(`physical direction class "${name}"`), `${name} is caught`)
}

const { hits, fileCount } = checkDirs([fixtures])
assert.equal(fileCount, 4, "*.test.ts is skipped; .svelte and .css are counted")
assert.ok(
  hits.some(
    (hit) =>
      hit.file.replaceAll("\\", "/").endsWith("bad/extra.css") &&
      hit.reason.startsWith("separate .css"),
  ),
  "a separate .css file is caught",
)
assert.ok(!hits.some((hit) => hit.file.endsWith("global.css")), "global.css serbest")
assert.ok(
  !hits.some((hit) => hit.file.endsWith("Page.test.ts")),
  "test-file violations are not reported",
)
assert.ok(!hits.some((hit) => hit.file.includes("/good/")), "good/ temiz")

console.log("check-admin-ui self-test ok")
