#!/usr/bin/env node
// Visual parity of the site editor and AI Builder against the recorded reference frames in
// docs/ai-builder-screenshots (docs/09 AIB1–AIB9). The frames come from a screen recording, so
// the browser chrome is cut off and the presenter's video corner is masked on both sides.
//   WA_USER=… WA_PASS=… node scripts/parity/ai-builder.mjs   → e2e/parity/.out/ai-builder/
// Env: WA_URL (http://localhost:4321), CHROME_PATH (/usr/bin/google-chrome-stable), HEADED=1.
// Writes <id>.png (reference | ours side by side) and prints the diff ratio per screen.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium } from "playwright-core"
import { PNG } from "pngjs"
import { comparePng, credentialsFrom, joinUrl } from "./lib.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const shots = join(root, "docs/ai-builder-screenshots")
const out = join(root, "e2e/parity/.out/ai-builder")
const base = process.env.WA_URL ?? "http://localhost:4321"
const { user, pass } = credentialsFrom(process.env, "WA")

const EDITOR = "/wa-admin/appearance/editor"
const BUILDER = "/wa-admin/appearance/ai-builder"
const CHROME = 46 // browser tab and address bar in the wide frames
const VIDEO = { width: 250, height: 280 } // presenter video, bottom start corner
const canvas = (page) => page.frameLocator("iframe[title='Editor canvas']")
const image = async (page) => {
  const img = canvas(page).locator("[data-wa-type='core/image'] img").first()
  await img.scrollIntoViewIfNeeded()
  await img.click()
}

// Narrow frames are crops of the page: `anchor` is a text (or with `box`, a text field's name)
// whose centre sits at `at` in the frame.
const SCREENS = [
  { id: "aib1", file: "012709", path: BUILDER, anchor: "AI website builder", at: [470, 90] },
  {
    id: "aib2",
    file: "012735",
    path: `${BUILDER}?view=chat`,
    anchor: "Reply…",
    at: [441, 769],
    box: true,
  },
  {
    id: "aib3",
    file: "012752",
    path: `${BUILDER}?view=summary`,
    anchor: "Create my site",
    at: [344, 643],
  },
  { id: "aib4", file: "012812", path: `${BUILDER}?view=generating` },
  { id: "aib5", file: "012826", path: EDITOR },
  {
    id: "aib6",
    file: "012908",
    path: EDITOR,
    act: (page) =>
      canvas(page)
        .locator("[data-wa-type='core/cover'] > *")
        .first()
        .click({ position: { x: 40, y: 300 } }),
  },
  { id: "aib7", file: "012921", path: EDITOR }, // palette suggestions are not built: compared with the idle panel
  {
    id: "aib8",
    file: "013000",
    path: EDITOR,
    act: async (page) => {
      await image(page)
      await canvas(page).getByRole("button", { name: "Replace" }).click()
    },
  },
  {
    id: "aib9",
    file: "013021",
    path: EDITOR,
    act: async (page) => {
      await image(page)
      await canvas(page).getByRole("button", { name: "Edit with AI" }).click()
    },
  },
]

function crop(png, x, y, width, height) {
  const part = new PNG({ width, height })
  PNG.bitblt(png, part, x, y, width, height, 0, 0)
  return part
}

function maskVideo(png) {
  for (let y = png.height - VIDEO.height; y < png.height; y++) {
    for (let x = 0; x < VIDEO.width; x++)
      png.data.fill(0, (y * png.width + x) * 4, (y * png.width + x) * 4 + 3)
  }
}

function sideBySide(a, b) {
  const both = new PNG({ width: a.width + b.width + 8, height: Math.max(a.height, b.height) })
  both.data.fill(255)
  PNG.bitblt(a, both, 0, 0, a.width, a.height, 0, 0)
  PNG.bitblt(b, both, 0, 0, b.width, b.height, a.width + 8, 0)
  return PNG.sync.write(both)
}

mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome-stable",
  headless: process.env.HEADED !== "1",
})
const context = await browser.newContext()
const signIn = await context.request.post(joinUrl(base, "/wa-api/auth/sign-in/email"), {
  headers: { "X-WA-Request": "1", Origin: base },
  data: { email: user, password: pass },
})
if (!signIn.ok()) throw new Error(`sign-in failed: ${signIn.status()}`)

for (const screen of SCREENS) {
  const frame = PNG.sync.read(readFileSync(join(shots, `Screenshot_20261208_${screen.file}.png`)))
  const wide = !screen.anchor
  const reference = wide ? crop(frame, 0, CHROME, frame.width, frame.height - CHROME) : frame
  const page = await context.newPage()
  await page.setViewportSize(
    wide ? { width: reference.width, height: reference.height } : { width: 1440, height: 1000 },
  )
  await page.goto(joinUrl(base, screen.path), { waitUntil: "networkidle" })
  if (screen.path === EDITOR) await canvas(page).locator("[data-wa-block]").first().waitFor()
  await screen.act?.(page)
  await page.waitForTimeout(800)
  let ours = PNG.sync.read(await page.screenshot())
  if (!wide) {
    const anchor = screen.box
      ? page.getByRole("textbox", { name: screen.anchor })
      : page.getByText(screen.anchor, { exact: true }).first()
    const box = await anchor.boundingBox()
    if (!box) throw new Error(`${screen.id}: anchor not visible`)
    const x = Math.max(0, Math.round(box.x + box.width / 2 - screen.at[0]))
    const y = Math.max(0, Math.round(box.y + box.height / 2 - screen.at[1]))
    ours = crop(
      ours,
      x,
      y,
      Math.min(reference.width, ours.width - x),
      Math.min(reference.height, ours.height - y),
    )
  }
  if (wide) {
    maskVideo(reference)
    maskVideo(ours)
  }
  const { ratio } = comparePng(PNG.sync.write(reference), PNG.sync.write(ours))
  writeFileSync(join(out, `${screen.id}.png`), sideBySide(reference, ours))
  console.log(
    `${screen.id}\t${(ratio * 100).toFixed(1)}% different\t${join(out, `${screen.id}.png`)}`,
  )
  await page.close()
}
await browser.close()
