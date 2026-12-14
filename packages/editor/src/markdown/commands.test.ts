import { describe, expect, it } from "vitest"
import { insertImage, insertLink, toggleLines, wrapSelection } from "./commands.ts"

const select = (value: string, selected: string) => {
  const start = value.indexOf(selected)
  return { value, selectionStart: start, selectionEnd: start + selected.length }
}

describe("markdown toolbar commands", () => {
  it("wraps and unwraps bold, italic and code marks", () => {
    const bold = wrapSelection(select("wombat digs", "digs"), "**")
    expect(bold).toEqual({
      value: "wombat **digs**",
      selectionStart: 9,
      selectionEnd: 13,
    })
    const italic = wrapSelection(select("wombat digs", "digs"), "*")
    expect(italic.value).toBe("wombat *digs*")
    const code = wrapSelection(select("run now", "now"), "`")
    expect(code.value).toBe("run `now`")
  })

  it("unwraps a selection that already has the markers", () => {
    const state = select("wombat **digs**", "**digs**")
    const unwrapped = wrapSelection(state, "**")
    expect(unwrapped.value).toBe("wombat digs")
    expect(unwrapped.value.slice(unwrapped.selectionStart, unwrapped.selectionEnd)).toBe("digs")
    const outside = wrapSelection(
      {
        value: "**digs**",
        selectionStart: 2,
        selectionEnd: 6,
      },
      "**",
    )
    expect(outside.value).toBe("digs")
  })

  it("inserts an empty marker pair with the caret between them", () => {
    const state = { value: "", selectionStart: 0, selectionEnd: 0 }
    expect(wrapSelection(state, "**")).toEqual({
      value: "****",
      selectionStart: 2,
      selectionEnd: 2,
    })
  })

  it("prefixes and un-prefixes lines for headings, lists and quotes", () => {
    const one = { value: "Field log", selectionStart: 3, selectionEnd: 3 }
    const heading = toggleLines(one, "heading")
    expect(heading.value).toBe("## Field log")
    expect(heading.selectionStart).toBe(6)
    expect(toggleLines(heading, "heading").value).toBe("Field log")

    const lines = { value: "Claws\nSnout", selectionStart: 0, selectionEnd: 11 }
    const bullet = toggleLines(lines, "bullet")
    expect(bullet.value).toBe("- Claws\n- Snout")
    expect(toggleLines(bullet, "bullet").value).toBe("Claws\nSnout")

    const numbered = toggleLines(lines, "numbered")
    expect(numbered.value).toBe("1. Claws\n2. Snout")
    expect(toggleLines(numbered, "numbered").value).toBe("Claws\nSnout")

    const quote = toggleLines(one, "quote")
    expect(quote.value).toBe("> Field log")
  })

  it("wraps a selection as a link with the URL selected", () => {
    const linked = insertLink(select("see the site", "site"))
    expect(linked.value).toBe("see the [site](https://)")
    expect(linked.value.slice(linked.selectionStart, linked.selectionEnd)).toBe("https://")
    const custom = insertLink(select("see the site", "site"), "/docs")
    expect(custom.value).toBe("see the [site](/docs)")
  })

  it("inserts an image markdown at the selection", () => {
    const state = { value: "Before\nAfter", selectionStart: 7, selectionEnd: 7 }
    const image = insertImage(state, "Burrow", "/wa-media/burrow.png")
    expect(image.value).toBe("Before\n![Burrow](/wa-media/burrow.png)After")
    expect(image.selectionStart).toBe(image.value.length - "After".length)
  })
})
