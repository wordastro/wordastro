// Target selectors and reference-property normalisation for compare-ui-tokens.mjs.

export const PROPS = [
  "color",
  "background-color",
  "border-top-width",
  "border-left-width",
  "border-top-color",
  "border-left-color",
  "border-radius",
  "font-size",
  "font-weight",
  "line-height",
  "height",
  "padding",
  "box-shadow",
]

export const TARGETS = [
  {
    name: "button primary (lg)",
    selector: '[data-slot="button"][data-variant="default"][data-size="lg"]',
    ref: ["buttonPrimary", "normal"],
  },
  {
    name: "button outline (default)",
    selector: '[data-slot="button"][data-variant="outline"][data-size="default"]',
    ref: ["button", "normal"],
  },
  {
    name: "input",
    selector: '[data-slot="input"][data-size="default"]',
    ref: ["inputText", "normal"],
  },
  {
    name: "native select",
    selector: '[data-slot="native-select"][data-size="default"]',
    ref: ["select", "normal"],
  },
  {
    name: "select trigger",
    selector: '[data-slot="select-trigger"][data-size="default"]',
    ref: ["select", "normal"],
  },
  { name: "checkbox", selector: 'input[type="checkbox"]', ref: ["checkbox", "normal"] },
  {
    name: "table th",
    selector: '[data-slot="table-head"]',
    ref: ["tableHeadTh", "normal"],
    skip: ["padding"],
  },
  {
    name: "table td",
    selector: '[data-slot="table-cell"]',
    ref: ["tableTd", "normal"],
    skip: ["height", "padding"],
  },
  {
    name: "alert default",
    selector: '[data-slot="alert"]',
    ref: ["notice", "normal"],
    skip: ["height"],
  },
  {
    name: "alert destructive",
    selector: '[data-slot="alert"][data-variant="destructive"]',
    ref: ["noticeError", "normal"],
    skip: ["height"],
  },
]

export const FOCUS = [
  {
    name: "button primary focus",
    selector: '[data-slot="button"][data-variant="default"][data-size="lg"]',
    ref: ["buttonPrimary", "focus"],
  },
  {
    name: "button outline focus",
    selector: '[data-slot="button"][data-variant="outline"][data-size="default"]',
    ref: ["button", "focus"],
  },
  {
    name: "input focus",
    selector: '[data-slot="input"][data-size="default"]',
    ref: ["inputText", "focus"],
  },
  { name: "checkbox focus", selector: 'input[type="checkbox"]', ref: ["checkbox", "focus"] },
]

const expand = (value) => {
  const parts = String(value ?? "")
    .trim()
    .split(/\s+/)
  if (parts.length === 1) return [parts[0], parts[0], parts[0], parts[0]].join(" ")
  if (parts.length === 2) return [parts[0], parts[1], parts[0], parts[1]].join(" ")
  if (parts.length === 3) return [parts[0], parts[1], parts[2], parts[1]].join(" ")
  return parts.slice(0, 4).join(" ")
}

export const norm = (prop, value) => {
  let text = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
  if (prop === "padding" || prop === "border-radius") text = expand(text)
  if (prop === "box-shadow") {
    text = text
      .replace(/rgba\(0, 0, 0, 0\) 0px 0px 0px 0px(, )?/g, "")
      .replace(/^,\s*/, "")
      .replace(/,\s*$/, "")
      .trim()
    if (text === "" || text === "none") text = "none"
  }
  return text
}

export const borderSide = (shorthand, side) => {
  if (!shorthand) return null
  let text = shorthand
  if (text.includes(":")) {
    const match = text.match(new RegExp(`${side}:\\s*([^;]+)`))
    if (!match) return null
    text = match[1]
  }
  return {
    width: text.match(/(\d+(?:\.\d+)?px)/)?.[1] ?? "",
    color: text.match(/rgba?\([^)]*\)/)?.[0] ?? "",
  }
}

export const expectedValue = (record, prop) => {
  if (prop === "border-top-width" || prop === "border-top-color")
    return borderSide(record.border, "top")?.[prop.endsWith("width") ? "width" : "color"]
  if (prop === "border-left-width" || prop === "border-left-color")
    return borderSide(record.border, "left")?.[prop.endsWith("width") ? "width" : "color"]
  return record[prop]
}

export const skipColor = (record, prop) => {
  if (prop === "border-top-color") return borderSide(record.border, "top")?.width === "0px"
  if (prop === "border-left-color") return borderSide(record.border, "left")?.width === "0px"
  return false
}
