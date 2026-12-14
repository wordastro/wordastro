// The canvas iframe's DOM: Astro renders the design with `data-wa-block` markers (display:
// contents wrappers), the island finds blocks in it and swaps in a fresh render after changes.
import type { BlockNode } from "@wa/blocks"

export const DESIGN = "[data-wa-design]"
export const DESIGN_CSS = "link[data-wa-design-css]"

/** The wrapper of a block; its first element child is the rendered block. */
export const wrapperOf = (key: string | null) =>
  key ? document.querySelector<HTMLElement>(`[data-wa-block="${CSS.escape(key)}"]`) : null

export const elementOf = (key: string | null) =>
  (wrapperOf(key)?.firstElementChild as HTMLElement | null) ?? null

/** The block under a click: the nearest marker, or null outside the design. */
export function blockAt(target: EventTarget | null): { key: string; type: string } | null {
  const marker = target instanceof Element ? target.closest<HTMLElement>("[data-wa-block]") : null
  if (!marker?.dataset.waBlock) return null
  return { key: marker.dataset.waBlock, type: marker.dataset.waType ?? "" }
}

export interface Box {
  top: number
  start: number
  width: number
  height: number
}

/** The block's box in viewport coordinates, measured from the inline start (RTL aware). */
export function boxOf(element: HTMLElement | null): Box | null {
  if (!element) return null
  const rect = element.getBoundingClientRect()
  const rtl = getComputedStyle(document.documentElement).direction === "rtl"
  return {
    top: rect.top,
    start: rtl ? document.documentElement.clientWidth - rect.right : rect.left,
    width: rect.width,
    height: rect.height,
  }
}

/**
 * Re-renders the design on the server from a draft tree (the canvas route's POST) and swaps
 * the markup and its delta stylesheet in place. Returns false when the response is unusable.
 */
export async function rerender(url: string, blocks: BlockNode[]): Promise<boolean> {
  const body = new FormData()
  body.set("content", JSON.stringify(blocks))
  const response = await fetch(url, { method: "POST", body })
  if (!response.ok) return false
  const next = new DOMParser().parseFromString(await response.text(), "text/html")
  const design = next.querySelector(DESIGN)
  const current = document.querySelector(DESIGN)
  if (!design || !current) return false
  current.innerHTML = design.innerHTML
  const sheet = next.querySelector<HTMLLinkElement>(DESIGN_CSS)
  const link = document.querySelector<HTMLLinkElement>(DESIGN_CSS)
  if (sheet && link) link.href = sheet.href
  else if (sheet) document.head.append(sheet)
  else link?.remove()
  return true
}
