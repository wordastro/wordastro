#!/usr/bin/env node
// check-admin-ui.mjs için öz-test: temiz ve bilerek bozulmuş fixture'lara karşı.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { checkDirs, scanCss, scanText } from "./check-admin-ui.mjs"

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "__fixtures__/admin-ui")
const file = (name) => readFileSync(join(fixtures, name), "utf8")

assert.deepEqual(scanText(file("good/Page.svelte")), [], "temiz dosyada ihlal yok")
assert.deepEqual(scanCss(file("good/global.css")), [], "değişken ve direktifler serbest")

const badCss = scanCss(file("bad/extra.css"))
const hasCss = (text) => badCss.some((hit) => hit.reason.includes(text))
assert.ok(hasCss('ham CSS bildirimi "padding: 1rem"'), "ham özellik bildirimi yakalanır")
assert.ok(hasCss('ham CSS bildirimi "color: red"'), "@utility içindeki ham bildirim yakalanır")
assert.ok(hasCss("@utility kullanılmaz"), "@utility yakalanır")

const bad = scanText(file("bad/Page.svelte"))
const has = (text) => bad.some((hit) => hit.reason.includes(text))
assert.ok(has('yasak UI import\'u "bits-ui"'), "bits-ui yakalanır")
assert.ok(has('yasak UI import\'u "flowbite-svelte"'), "flowbite-svelte yakalanır")
assert.ok(has('yasak UI import\'u "@skeletonlabs/skeleton"'), "dinamik import yakalanır")
assert.ok(has('ham renk değeri "#ff0055"'), "ham hex yakalanır")
assert.ok(has('ham renk değeri "rgba("'), "ham rgb yakalanır")
assert.ok(has('arbitrary renk sınıfı "bg-[#1e293b]"'), "bg-[#...] yakalanır")
assert.ok(has('arbitrary renk sınıfı "text-[rgb(10,20,30)]"'), "text-[rgb(...)] yakalanır")
assert.ok(
  has('arbitrary renk sınıfı "border-[color:var(--x)]"'),
  "color: türlü arbitrary yakalanır",
)
assert.ok(!has('ham renk değeri "#1e293b"'), "arbitrary sınıf içindeki hex iki kez sayılmaz")
assert.ok(has("style= özniteliği"), "style= yakalanır")
assert.ok(has("<style> bloğu"), "<style> yakalanır")

const { hits, fileCount } = checkDirs([fixtures])
assert.equal(fileCount, 4, "*.test.ts atlanır; .svelte ve .css sayılır")
assert.ok(
  hits.some((hit) => hit.file.endsWith("bad/extra.css") && hit.reason.startsWith("ayrı .css")),
  "ayrı .css dosyası yakalanır",
)
assert.ok(!hits.some((hit) => hit.file.endsWith("global.css")), "global.css serbest")
assert.ok(
  !hits.some((hit) => hit.file.endsWith("Page.test.ts")),
  "test dosyası ihlalleri raporlanmaz",
)
assert.ok(!hits.some((hit) => hit.file.includes("/good/")), "good/ temiz")

console.log("check-admin-ui self-test ok")
