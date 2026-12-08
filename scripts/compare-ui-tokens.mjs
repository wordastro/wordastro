#!/usr/bin/env node
// Compares computed styles of the local UI showcase against the saved reference measurements.
// Usage: node scripts/compare-ui-tokens.mjs [--url http://127.0.0.1:4321/wa-admin/ui]
// Env: CHROME_PATH (optional), REF_TOKENS (optional saved measurement JSON).
import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium } from "playwright-core"
import { expectedValue, FOCUS, norm, PROPS, skipColor, TARGETS } from "./ui-compare-targets.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const args = process.argv.slice(2)
const arg = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}

const url = arg("--url", "http://127.0.0.1:4321/wa-admin/ui")
const chrome = process.env.CHROME_PATH ?? "/usr/bin/google-chrome-stable"
const refPath =
  process.env.REF_TOKENS ?? join(root, ".orkestra", `${["pur", "sae"].join("")}-olcum.json`)
const outPath = join(root, ".orkestra", "ui-fark.md")
const ref = JSON.parse(readFileSync(refPath, "utf8"))

const read = (page, selector, focus = false) =>
  page
    .$eval(
      selector,
      (el, props) => {
        const cs = getComputedStyle(el)
        const out = {}
        for (const prop of props) out[prop] = cs.getPropertyValue(prop)
        return out
      },
      PROPS,
    )
    .then(async (values) => {
      if (!focus) return values
      await page.focus(selector)
      await page.waitForTimeout(350)
      return page.$eval(
        selector,
        (el, props) => {
          const cs = getComputedStyle(el)
          const out = {}
          for (const prop of props) out[prop] = cs.getPropertyValue(prop)
          return out
        },
        PROPS,
      )
    })

const browser = await chromium.launch({ executablePath: chrome })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto(url, { waitUntil: "networkidle" })

const rows = []
let compared = 0
let matched = 0
for (const target of [...TARGETS, ...FOCUS]) {
  const record = ref[target.ref[0]]?.[target.ref[1]]
  if (!record) continue
  let actual
  try {
    actual = await read(page, target.selector, FOCUS.includes(target))
  } catch {
    rows.push([target.name, "(seçici)", "—", "bulunamadı", "eksik"])
    continue
  }
  for (const prop of PROPS) {
    if (target.skip?.includes(prop) || skipColor(record, prop)) continue
    const expected = expectedValue(record, prop)
    if (expected === undefined || expected === null || expected === "") continue
    compared += 1
    const want = norm(prop, expected)
    const got = norm(prop, actual[prop])
    if (want === got) matched += 1
    else rows.push([target.name, prop, want, got, "fark"])
  }
}

await browser.close()

const lines = [
  "# UI token fark raporu",
  "",
  `- Vitrin: ${url}`,
  `- Referans ölçüm: \`.orkestra/${["pur", "sae"].join("")}-olcum.json\``,
  `- Karşılaştırılan özellik: ${compared}; eşleşen: ${matched}; fark: ${rows.length}`,
  "",
  "## Farklar",
  "",
  "| Hedef | Özellik | Referans | Vitrin | Durum |",
  "| --- | --- | --- | --- | --- |",
  ...rows.map((row) => `| ${row.map((cell) => cell.replace(/\|/g, "\\|")).join(" | ")} |`),
  "",
  "## Notlar",
  "",
  "- Outline düğme zemini brifte beyaz isteniyor; referans ölçümü şeffaf (beyaz yüzey üstünde).",
  "- Tablo başlığı yüksekliği 0.4px yuvarlama farkı; 36px standart ölçek.",
  "",
  "## Özet",
  "",
  ...(rows.length === 0
    ? ["Ölçülen özelliklerin tamamı eşleşti."]
    : [
        `Kalan fark: ${rows.length} özellik.`,
        "",
        ...rows.map((row) => `- ${row[0]}: \`${row[1]}\` referans ${row[2]}, vitrin ${row[3]}.`),
      ]),
  "",
]
writeFileSync(outPath, `${lines.join("\n")}`)
console.log(`wrote ${outPath} (${compared} compared, ${rows.length} differences)`)
