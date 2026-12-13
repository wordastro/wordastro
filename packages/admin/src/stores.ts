import { persistentMap } from "@nanostores/persistent"

/** Per-browser admin preferences (docs/06 §0), persisted in localStorage under `wa:prefs:*`. */
export type AdminPrefs = {
  sidebarCollapsed: "true" | "false"
}

export const PREFS_PREFIX = "wa:prefs:"

export const $prefs = persistentMap<AdminPrefs>(PREFS_PREFIX, { sidebarCollapsed: "false" })

export function toggleSidebar(): boolean {
  const collapsed = $prefs.get().sidebarCollapsed !== "true"
  $prefs.setKey("sidebarCollapsed", collapsed ? "true" : "false")
  return collapsed
}
