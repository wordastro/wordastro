declare namespace App {
  interface Locals {
    /** Cache tags of the rendered page; the middleware stores the page under them. */
    waCacheTags?: string[]
    /** Admin UI language, set by `requireAdmin` / `adminI18n` (lib/admin.ts). */
    waI18n?: import("@wa/i18n").WaI18n
  }
}
