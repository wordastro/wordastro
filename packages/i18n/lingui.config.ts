// Lingui CLI config, derived from locales.ts. Run through `bun run locale:extract` / `locale:compile`.
import { formatter } from "@lingui/format-po"
import { tCallExtractor } from "./extractor.ts"
import { LOCALES, SOURCE_LOCALE } from "./locales.ts"

export default {
  sourceLocale: SOURCE_LOCALE,
  locales: LOCALES.map((locale) => locale.code),
  fallbackLocales: { default: SOURCE_LOCALE },
  // The English source text is the message id, so `t("Posts")` needs no hashing at runtime.
  format: formatter({ explicitIdAsDefault: true, lineNumbers: false }),
  extractors: [tCallExtractor],
  compileNamespace: "ts",
  orderBy: "messageId",
  catalogs: [
    {
      path: "<rootDir>/locales/{locale}/messages",
      include: [
        "<rootDir>/src",
        "<rootDir>/../admin/src",
        "<rootDir>/../editor/src",
        "<rootDir>/../core/src",
        "<rootDir>/../../apps/web/src/pages/wa-admin",
        "<rootDir>/../../apps/web/src/components/admin",
        "<rootDir>/../../apps/web/src/lib",
      ],
      exclude: ["**/*.test.ts"],
    },
  ],
}
