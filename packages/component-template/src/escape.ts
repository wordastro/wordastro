// HTML escaping and URL attribute filtering for the template renderer.
import { isSafeHref } from "@wa/blocks/rich-text"

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}

/** Dynamic text and every attribute value. */
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (ch) => ESCAPES[ch] ?? ch)

/**
 * Static template text is HTML source (entities such as `&copy;` stay as written), so only the
 * characters that could open markup are escaped.
 */
export const escapeStaticText = (value: string) => value.replace(/[<>]/g, (ch) => ESCAPES[ch] ?? ch)

/** Attributes whose value is a URL; each one goes through `isSafeHref`. */
const URL_ATTRS = new Set([
  "href",
  "src",
  "action",
  "formaction",
  "poster",
  "cite",
  "data",
  "background",
  "codebase",
  "manifest",
  "ping",
  "xlink:href",
  "imagesrcset",
  "srcset",
])

const isSafeUrl = (value: string) => value.trim() === "" || isSafeHref(value)

/** `srcset`: "url 1x, url 2x"; every candidate URL must be safe. */
const isSafeSrcset = (value: string) =>
  value.split(",").every((candidate) => isSafeUrl(candidate.trim().split(/\s+/)[0] ?? ""))

/** False for event handlers, `srcdoc` and directives; the attribute is dropped. */
export function isAllowedAttrName(name: string): boolean {
  const lower = name.toLowerCase()
  return (
    !lower.startsWith("on") &&
    lower !== "srcdoc" &&
    (!lower.includes(":") || lower === "xlink:href")
  )
}

/** False when a URL attribute holds an unsafe URL; the attribute is dropped. */
export function isAllowedAttrValue(name: string, value: string): boolean {
  const lower = name.toLowerCase()
  if (!URL_ATTRS.has(lower)) return true
  return lower.endsWith("srcset") ? isSafeSrcset(value) : isSafeUrl(value)
}
