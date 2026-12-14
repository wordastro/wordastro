// Editor view preferences from the header's Options menu, kept per browser next to the admin's
// own `wa:prefs:*` keys (the layout reads `editorFullscreen` before first paint).
export type EditorPref = "topToolbar" | "spotlight" | "fullscreen"

const DEFAULTS: Record<EditorPref, boolean> = {
  topToolbar: false,
  spotlight: false,
  fullscreen: true,
}
const keyOf = (name: EditorPref) => `wa:prefs:editor${name[0]?.toUpperCase()}${name.slice(1)}`

function read(name: EditorPref): boolean {
  const stored = globalThis.localStorage?.getItem(keyOf(name))
  return stored === null || stored === undefined ? DEFAULTS[name] : stored === "true"
}

export class EditorPrefs {
  values = $state<Record<EditorPref, boolean>>({
    topToolbar: read("topToolbar"),
    spotlight: read("spotlight"),
    fullscreen: read("fullscreen"),
  })

  toggle(name: EditorPref) {
    const next = !this.values[name]
    this.values[name] = next
    globalThis.localStorage?.setItem(keyOf(name), String(next))
    // Leaving fullscreen shows the admin menu the layout keeps hidden (AdminLayout).
    if (name === "fullscreen") {
      document.querySelector<HTMLElement>("[data-wa-shell]")?.toggleAttribute("data-chrome", !next)
    }
  }
}
