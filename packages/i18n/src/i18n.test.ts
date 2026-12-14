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

describe("error messages", () => {
  const tr = createI18n("tr")

  it("translates a service error message", () => {
    expect(tr.t("You cannot delete your own account.")).toBe(
      "Kendi hesab\u0131n\u0131z\u0131 silemezsiniz.",
    )
  })

  it("maps zod built-in messages to translated templates", () => {
    expect(tr.t("Invalid input: expected string, received undefined")).toBe("Bu alan zorunludur.")
    expect(tr.t("Too big: expected string to have <=200 characters")).toBe(
      "En fazla 200 karakter kullan\u0131n.",
    )
    expect(tr.t("Entry not found")).toBe("\u0130\u00e7erik bulunamad\u0131")
  })

  it("maps core messages that carry values", () => {
    expect(tr.t("Missing capability: users:edit")).toBe("Eksik yetki: users:edit")
    expect(tr.t("Menus nest at most 3 levels deep.")).toBe(
      "Men\u00fcler en fazla 3 d\u00fczey i\u00e7 i\u00e7e olabilir.",
    )
    expect(createI18n("en").t("Too big: expected array to have <=1 items")).toBe(
      "Choose at most 1 item.",
    )
  })

  it("translates plugin hook failures and keeps the plugin's own reason", () => {
    expect(tr.t("A plugin hook failed (seo-kit)")).toBe(
      "Bir eklenti bu i\u015flemi tamamlayamad\u0131 (seo-kit).",
    )
    expect(tr.t("seo-kit: Title needs a keyword.")).toBe(
      "Bir eklenti bu i\u015flemi durdurdu (seo-kit). Title needs a keyword.",
    )
  })

  it("keeps unknown messages in English", () => {
    expect(tr.t("Something only a plugin says.")).toBe("Something only a plugin says.")
    expect(createI18n("en").t("Invalid input: expected string, received undefined")).toBe(
      "This field is required.",
    )
  })
})
