// Lunaria translation dashboard, derived from locales.ts; tracks the PO catalogs.
// `bun run lunaria` writes a static dashboard to dist/lunaria (gitignored).
import { defineConfig } from "@lunariajs/core/config"
import { LOCALES, type LocaleDef, SOURCE_LOCALE } from "./locales.ts"

const toLunaria = (locale: LocaleDef) => ({ label: locale.label, lang: locale.code })
const source = LOCALES.find((locale) => locale.code === SOURCE_LOCALE)
const targets = LOCALES.filter((locale) => locale.code !== SOURCE_LOCALE).map(toLunaria)
const [first, ...rest] = targets
if (!source || !first) throw new Error("locales.ts needs the source locale and one translation")

export default defineConfig({
  repository: { name: "wordastro/wordastro", rootDir: "packages/i18n" },
  sourceLocale: toLunaria(source),
  locales: [first, ...rest],
  files: [
    {
      include: [`locales/${SOURCE_LOCALE}/messages.po`],
      pattern: "locales/@lang/@path",
      type: "dictionary",
    },
  ],
  outDir: "./dist/lunaria",
})
