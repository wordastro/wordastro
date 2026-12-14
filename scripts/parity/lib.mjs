// Visual parity helpers between the local reference app and the WordAstro admin:
// pure functions, no browser (capture.mjs uses them).
import pixelmatch from "pixelmatch"
import { PNG } from "pngjs"

const NAME = /^[a-z0-9][a-z0-9-]*$/

function screensOf(data, file) {
  if (!Array.isArray(data?.screens) || data.screens.length === 0) {
    throw new Error(`${file}: a non-empty \`screens\` array is required`)
  }
  return data.screens
}

function validMask(screen, where, side) {
  const list = screen.mask?.[side] ?? []
  if (!Array.isArray(list) || list.some((sel) => typeof sel !== "string")) {
    throw new Error(`${where}: mask.${side} must be a selector array`)
  }
}

const WAIT_UNTIL = ["load", "domcontentloaded", "networkidle"]
// One step per object: what it does, plus an optional `frame` (iframe selector) for click/waitFor.
const ACTION_KINDS = ["click", "press", "type", "move", "wait", "waitFor"]

function validAction(action, where) {
  const kinds = Object.keys(action ?? {}).filter((key) => key !== "frame")
  const [kind] = kinds
  if (kinds.length !== 1 || !ACTION_KINDS.includes(kind)) {
    throw new Error(`${where}: an action needs exactly one of ${ACTION_KINDS.join(", ")}`)
  }
  const value = action[kind]
  const ok =
    kind === "move"
      ? Array.isArray(value) && value.length === 2 && value.every(Number.isFinite)
      : kind === "wait"
        ? Number.isInteger(value) && value >= 0 && value <= 10_000
        : typeof value === "string" && value !== ""
  if (!ok) throw new Error(`${where}: bad value for "${kind}"`)
  if (action.frame !== undefined && !["click", "waitFor"].includes(kind)) {
    throw new Error(`${where}: "frame" only goes with click or waitFor`)
  }
}

/** Optional per-side steps after the page loads (`actions.<side>`) and the load event to wait for. */
function validSteps(screen, where, side) {
  const list = screen.actions?.[side] ?? []
  if (!Array.isArray(list)) throw new Error(`${where}: actions.${side} must be an array`)
  for (const action of list) validAction(action, `${where}: actions.${side}`)
  if (screen.waitUntil !== undefined && !WAIT_UNTIL.includes(screen.waitUntil)) {
    throw new Error(`${where}: waitUntil must be one of ${WAIT_UNTIL.join(", ")}`)
  }
}

/** Tracked screens.json is validated; each screen has `id`, `waPath` and `mask.wa`. */
export function parseScreens(json) {
  const data = typeof json === "string" ? JSON.parse(json) : json
  const seen = new Set()
  for (const screen of screensOf(data, "screens.json")) {
    const where = `screens.json: "${screen?.id ?? "?"}"`
    if (!NAME.test(screen?.id ?? ""))
      throw new Error(`${where}: id must use lowercase letters, digits and -`)
    if (seen.has(screen.id)) throw new Error(`${where}: id tekrar ediyor`)
    seen.add(screen.id)
    if (typeof screen.waPath !== "string" || !screen.waPath.startsWith("/")) {
      throw new Error(`${where}: waPath must start with "/"`)
    }
    validMask(screen, where, "wa")
    validSteps(screen, where, "wa")
  }
  return data
}

/** Local reference.local.json is validated; each screen has `id`, `refPath` and `mask.ref`. */
export function parseReference(json) {
  const data = typeof json === "string" ? JSON.parse(json) : json
  const seen = new Set()
  for (const screen of screensOf(data, "reference.local.json")) {
    const where = `reference.local.json: "${screen?.id ?? "?"}"`
    if (!NAME.test(screen?.id ?? ""))
      throw new Error(`${where}: id must use lowercase letters, digits and -`)
    if (seen.has(screen.id)) throw new Error(`${where}: id tekrar ediyor`)
    seen.add(screen.id)
    if (typeof screen.refPath !== "string" || !screen.refPath.startsWith("/")) {
      throw new Error(`${where}: refPath must start with "/"`)
    }
    validMask(screen, where, "ref")
    validSteps(screen, where, "ref")
  }
  return data
}

/** Joins tracked screens with the local reference screens by id; both sides must match exactly. */
export function mergeScreens(config, reference) {
  const byId = new Map(reference.screens.map((screen) => [screen.id, screen]))
  const merged = config.screens.map((screen) => {
    const ref = byId.get(screen.id)
    if (!ref) throw new Error(`reference.local.json: no reference screen for "${screen.id}"`)
    return { id: screen.id, refPath: ref.refPath, waPath: screen.waPath }
  })
  const known = new Set(config.screens.map((screen) => screen.id))
  const extra = reference.screens.filter((screen) => !known.has(screen.id))
  if (extra.length) {
    throw new Error(
      `reference.local.json: fazladan ekran(lar): ${extra.map((s) => s.id).join(", ")}`,
    )
  }
  return merged
}

/** Shared masks (`defaults.mask`) plus the screen's own masks for one side. */
export function masksFor(data, screen, side) {
  return [...(data.defaults?.mask?.[side] ?? []), ...(screen.mask?.[side] ?? [])]
}

/** Credentials come only from the environment; a missing variable is named. */
export function credentialsFrom(env, prefix) {
  const user = env[`${prefix}_USER`]
  const pass = env[`${prefix}_PASS`]
  const missing = [!user && `${prefix}_USER`, !pass && `${prefix}_PASS`].filter(Boolean)
  if (missing.length) throw new Error(`missing environment variables: ${missing.join(", ")}`)
  return { user, pass }
}

export function joinUrl(base, path) {
  return new URL(path, base.endsWith("/") ? base : `${base}/`).href
}

/** Pads both images into one canvas from the top-left; overflow counts as a difference. */
function padTo(png, width, height) {
  if (png.width === width && png.height === height) return png.data
  const out = new PNG({ width, height })
  // Opaque magenta: transparent padding would blend into a white page and look "equal".
  for (let i = 0; i < out.data.length; i += 4) out.data.set([255, 0, 255, 255], i)
  PNG.bitblt(png, out, 0, 0, png.width, png.height, 0, 0)
  return out.data
}

/** Compares two PNG buffers: { diffPixels, ratio, width, height, diffPng }. */
export function comparePng(bufA, bufB, { threshold = 0.1 } = {}) {
  const a = PNG.sync.read(bufA)
  const b = PNG.sync.read(bufB)
  const width = Math.max(a.width, b.width)
  const height = Math.max(a.height, b.height)
  const diff = new PNG({ width, height })
  const diffPixels = pixelmatch(
    padTo(a, width, height),
    padTo(b, width, height),
    diff.data,
    width,
    height,
    {
      threshold,
    },
  )
  return {
    diffPixels,
    ratio: diffPixels / (width * height),
    width,
    height,
    diffPng: PNG.sync.write(diff),
  }
}
