#!/usr/bin/env node
// Visual parity of the admin UI against a locally configured reference app (docs/19 test strategy).
//   node scripts/parity/capture.mjs                    reference → reference/, WA → .out/actual/, diff → .out/diff/
//   node scripts/parity/capture.mjs --reference-only   only reference screenshots (no WA)
//   node scripts/parity/capture.mjs --only posts-list  single screen (repeatable)
// A screen may set `waitUntil` (load event, default networkidle) and `actions.<side>` steps
// (click/press/type/move/wait/waitFor) run before the shot. After sign-in every request other
// than GET/HEAD is aborted, so a capture never saves anything on either side.
// Env: REF_USER, REF_PASS, WA_USER, WA_PASS (required, never written to disk);
//      REF_URL (http://localhost:8081), WA_URL (http://localhost:4321), CHROME_PATH (/usr/bin/google-chrome-stable),
//      HEADED=1 shows the browser.
// The reference login, paths and masks live in the gitignored e2e/parity/reference.local.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"
import { chromium } from "playwright-core"
import {
  comparePng,
  credentialsFrom,
  joinUrl,
  masksFor,
  mergeScreens,
  parseReference,
  parseScreens,
} from "./lib.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const parityDir = join(root, "e2e/parity")
const referencePath = join(parityDir, "reference.local.json")
const env = process.env

const { values: args } = parseArgs({
  options: {
    "reference-only": { type: "boolean", default: false },
    only: { type: "string", multiple: true },
    width: { type: "string" },
    height: { type: "string" },
  },
})

function readReference() {
  if (!existsSync(referencePath)) {
    throw new Error(
      `no reference configuration: ${relative(root, referencePath)}. ` +
        "Put the reference credentials, paths and masks in this file.",
    )
  }
  return parseReference(readFileSync(referencePath, "utf8"))
}

const config = parseScreens(readFileSync(join(parityDir, "screens.json"), "utf8"))
const reference = readReference()
const merged = mergeScreens(config, reference)
const selected = args.only ? merged.filter((s) => args.only.includes(s.id)) : merged
if (selected.length === 0) throw new Error(`--only matched nothing: ${args.only.join(", ")}`)

const refScreens = selected.map((s) => reference.screens.find((r) => r.id === s.id))
const waScreens = selected.map((s) => config.screens.find((w) => w.id === s.id))

const targets = [
  {
    side: "ref",
    base: env.REF_URL ?? "http://localhost:8081",
    creds: credentialsFrom(env, "REF"),
    login: reference.login.ref,
    layout: reference,
    screens: refScreens,
    pathOf: (s) => s.refPath,
    dir: join(parityDir, "reference"),
  },
]
if (!args["reference-only"]) {
  targets.push({
    side: "wa",
    base: env.WA_URL ?? "http://localhost:4321",
    creds: credentialsFrom(env, "WA"),
    login: config.login.wa,
    layout: config,
    screens: waScreens,
    pathOf: (s) => s.waPath,
    dir: join(parityDir, ".out/actual"),
  })
}

async function login(context, target) {
  const form = target.login
  const page = await context.newPage()
  await page.goto(joinUrl(target.base, form.path), { waitUntil: "domcontentloaded" })
  await page.fill(form.user, target.creds.user)
  await page.fill(form.pass, target.creds.pass)
  await Promise.all([page.waitForLoadState("networkidle"), page.click(form.submit)])
  if (page.url().includes(form.path)) {
    throw new Error(`${target.side}: sign-in failed (still at ${form.path})`)
  }
  await page.close()
}

async function act(page, action) {
  const scope = action.frame ? page.frameLocator(action.frame) : page
  if (action.click) await scope.locator(action.click).first().click()
  else if (action.waitFor) await scope.locator(action.waitFor).first().waitFor()
  else if (action.press) await page.keyboard.press(action.press)
  else if (action.type) await page.keyboard.type(action.type)
  else if (action.move) await page.mouse.move(...action.move, { steps: 4 })
  else if (action.wait !== undefined) await page.waitForTimeout(action.wait)
}

async function shoot(context, target, screen) {
  const page = await context.newPage()
  const url = joinUrl(target.base, target.pathOf(screen))
  const response = await page.goto(url, { waitUntil: screen.waitUntil ?? "networkidle" })
  if (!response?.ok())
    throw new Error(`${target.side} ${screen.id}: ${url} → ${response?.status()}`)
  for (const action of screen.actions?.[target.side] ?? []) await act(page, action)
  const mask = masksFor(target.layout, screen, target.side).map((sel) => page.locator(sel))
  const file = join(target.dir, `${screen.id}.png`)
  await page.screenshot({ path: file, mask, animations: "disabled", caret: "hide" })
  await page.close()
  return file
}

const viewport = {
  width: Number(args.width ?? config.viewport.width),
  height: Number(args.height ?? config.viewport.height),
}

const browser = await chromium.launch({
  executablePath: env.CHROME_PATH ?? "/usr/bin/google-chrome-stable",
  headless: !env.HEADED,
})
const shots = {}
try {
  for (const target of targets) {
    mkdirSync(target.dir, { recursive: true })
    const context = await browser.newContext({ viewport, reducedMotion: "reduce" })
    await login(context, target)
    await context.route("**/*", (route) =>
      ["GET", "HEAD"].includes(route.request().method()) ? route.continue() : route.abort(),
    )
    for (const screen of target.screens) {
      const file = await shoot(context, target, screen)
      shots[`${target.side}:${screen.id}`] = file
      console.log(`${target.side} ${screen.id} → ${relative(root, file)}`)
    }
    await context.close()
  }
} finally {
  await browser.close()
}

if (args["reference-only"]) {
  console.log(`parity: captured ${selected.length} reference screenshots`)
  process.exit(0)
}

const diffDir = join(parityDir, ".out/diff")
mkdirSync(diffDir, { recursive: true })
const report = selected.map((screen) => {
  const result = comparePng(
    readFileSync(shots[`ref:${screen.id}`]),
    readFileSync(shots[`wa:${screen.id}`]),
  )
  writeFileSync(join(diffDir, `${screen.id}.png`), result.diffPng)
  const mergedScreen = merged.find((s) => s.id === screen.id)
  const limit = mergedScreen?.maxDiffRatio ?? config.maxDiffRatio
  return { id: screen.id, ratio: result.ratio, limit, pass: result.ratio <= limit }
})
writeFileSync(join(parityDir, ".out/report.json"), `${JSON.stringify(report, null, 2)}\n`)
for (const row of report) {
  console.log(
    `${row.pass ? "ok  " : "DIFF"} ${row.id} ${(row.ratio * 100).toFixed(2)}% (limit ${(row.limit * 100).toFixed(2)}%)`,
  )
}
process.exit(report.every((row) => row.pass) ? 0 : 1)
