import { describe, expect, it } from "vitest"
import { extractCalls } from "../extractor.ts"
import { createI18n, i18nOf, parseAcceptLanguage, resolveLocale } from "./index.ts"

describe("resolveLocale", () => {
  it("prefers the user's locale over the site and the browser", () => {
    expect(resolveLocale({ user: "tr", site: "en", acceptLanguage: "en-US" })).toBe("tr")
  })

  it("uses the site language when the user has none", () => {
    expect(resolveLocale({ user: "", site: "tr", acceptLanguage: "en" })).toBe("tr")
  })

  it("skips unsupported values and falls through to Accept-Language", () => {
    expect(resolveLocale({ user: "de", site: "fr", acceptLanguage: "de;q=1, tr-TR;q=0.8" })).toBe(
      "tr",
    )
  })

  it("falls back to English", () => {
    expect(resolveLocale({})).toBe("en")
    expect(resolveLocale({ acceptLanguage: "ja, *;q=0.1" })).toBe("en")
  })

  it("orders Accept-Language by quality", () => {
    expect(parseAcceptLanguage("en;q=0.5, tr, fr;q=0")).toEqual(["tr", "en"])
  })
})

describe("createI18n", () => {
  it("returns Turkish for a known id", () => {
    expect(createI18n("tr").t("Dashboard")).toBe("Ba\u015flang\u0131\u00e7")
  })

  it("falls back to the English text for an id without a translation", () => {
    expect(createI18n("tr").t("A message nobody translated")).toBe("A message nobody translated")
  })

  it("serves English for unknown locales and missing locals", () => {
    expect(createI18n("xx").locale).toBe("en")
    expect(i18nOf({}).t("Dashboard")).toBe("Dashboard")
  })

  it("fills placeholders", () => {
    expect(createI18n("en").t("Howdy, {name}", { name: "Ada" })).toBe("Howdy, Ada")
  })
})

describe("extractCalls", () => {
  it("finds literal t() and msg() calls only", () => {
    const code = `t("One")\nmsg('Two')\nsplit("x")\nt(\`Three\`)\nt(\`\${x}\`)\nfoo.t("Four")\nadmin.i18n.t("Five")`
    expect(extractCalls(code).map((call) => call.id)).toEqual(["One", "Two", "Three", "Five"])
  })
})
