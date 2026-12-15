// Server-side mutation handler for Appearance → Styles: reads/writes site theme tokens and block
// styles, returning the refreshed state for the Astro page and Svelte islands.

import type { ServiceContext } from "@wa/core"
import {
  blockStylesSchema,
  getOptions,
  setOptions,
  THEME_VARIATIONS,
  themeTokensSchema,
} from "@wa/core"
import { msg } from "@wa/i18n"

export interface StylesNotice {
  kind: "success" | "error"
  message: string
}

export interface StylesState {
  stored: Record<string, string>
  blockStyles: Record<string, Record<string, string>>
  notice: StylesNotice | null
  errors: Record<string, string>
}

export async function loadStylesState(ctx: ServiceContext): Promise<StylesState> {
  const options = await getOptions(ctx, ["site:theme_tokens", "site:block_styles"])
  return {
    stored: (options["site:theme_tokens"] as Record<string, string>) ?? {},
    blockStyles: (options["site:block_styles"] as Record<string, Record<string, string>>) ?? {},
    notice: null,
    errors: {},
  }
}

export async function applyStylesPost(
  ctx: ServiceContext,
  request: Request,
  status: { value: number },
): Promise<StylesState> {
  const state = await loadStylesState(ctx)
  const form = await request.formData()
  if (form.get("do") === "block-style") {
    const blockType = String(form.get("block") ?? "")
    const fields = [
      ["color", "blockColor"],
      ["font", "blockFont"],
      ["fontSize", "blockFontSize"],
      ["appearance", "blockAppearance"],
      ["lineHeight", "blockLineHeight"],
      ["letterSpacing", "blockLetterSpacing"],
    ] as const
    const rawStyle: Record<string, string> = {}
    for (const [key, field] of fields) {
      const value = String(form.get(field) ?? "").trim()
      if (value) rawStyle[key] = value
    }
    const next: Record<string, Record<string, string>> = { ...state.blockStyles }
    if (blockType && Object.keys(rawStyle).length) next[blockType] = rawStyle
    else delete next[blockType]
    const parsed = blockStylesSchema.safeParse(next)
    if (parsed.success) {
      await setOptions(ctx, { "site:block_styles": parsed.data })
      state.blockStyles = parsed.data
      state.notice = { kind: "success", message: msg("Block styles saved.") }
    } else {
      for (const issue of parsed.error.issues) {
        const key = issue.path[1] === undefined ? "block" : String(issue.path[1])
        if (!state.errors[key]) state.errors[key] = issue.message
      }
      state.blockStyles = next
      state.notice = {
        kind: "error",
        message: msg("Block styles were not saved. Check the highlighted fields."),
      }
      status.value = 422
    }
    return state
  }
  if (form.get("do") === "variation") {
    const chosen = THEME_VARIATIONS.find((item) => item.id === String(form.get("variation") ?? ""))
    const parsed = chosen ? themeTokensSchema.safeParse(chosen.tokens) : null
    if (parsed?.success) {
      await setOptions(ctx, { "site:theme_tokens": parsed.data })
      state.stored = parsed.data
      state.notice = { kind: "success", message: msg("Style variation applied.") }
    } else {
      state.notice = { kind: "error", message: msg("Choose a style variation.") }
      status.value = 422
    }
    return state
  }
  if (form.get("do") === "reset") {
    await setOptions(ctx, { "site:theme_tokens": {} })
    state.stored = {}
    state.notice = { kind: "success", message: msg("Styles reset.") }
    return state
  }
  const present = String(form.get("present") ?? "")
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean)
  const raw: Record<string, string> = { ...state.stored }
  for (const key of present) {
    const value = String(form.get(key) ?? "").trim()
    if (value) raw[key] = value
    else delete raw[key]
  }
  const parsed = themeTokensSchema.safeParse(raw)
  if (parsed.success) {
    await setOptions(ctx, { "site:theme_tokens": parsed.data })
    state.stored = parsed.data
    state.notice = { kind: "success", message: msg("Styles saved.") }
  } else {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "surface")
      if (!state.errors[key]) state.errors[key] = issue.message
    }
    state.stored = raw
    state.notice = {
      kind: "error",
      message: msg("Styles were not saved. Check the highlighted fields."),
    }
    status.value = 422
  }
  return state
}
