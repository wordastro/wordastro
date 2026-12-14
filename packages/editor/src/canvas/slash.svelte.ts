// The slash menu ("/" at the start of an empty paragraph): which block it is in, the typed query
// after the slash and the highlighted match.
export class Slash {
  key = $state<string | null>(null)
  query = $state("")
  index = $state(0)

  /** Follows the paragraph's text: "/word" opens or filters the menu, anything else closes it. */
  follow(key: string, text: string) {
    const match = /^\/([\p{L}\p{N}-]*)$/u.exec(text)
    if (match) {
      if (this.key !== key || this.query !== match[1]) this.index = 0
      this.key = key
      this.query = match[1] ?? ""
    } else if (this.key === key) this.close()
  }

  move(delta: 1 | -1, count: number) {
    if (count > 0) this.index = (this.index + delta + count) % count
  }

  close() {
    this.key = null
    this.query = ""
    this.index = 0
  }
}
