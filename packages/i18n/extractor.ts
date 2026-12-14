// Lingui extractor for `t("...")`, `i18n.t("...")` and `msg("...")` calls with a literal first argument, in
// .ts, .astro and .svelte files (the Babel extractor cannot parse Astro templates).
const CALL =
  /(?<![\w$])(?:i18n\.t|(?<!\.)t|msg)\(\s*(?:"((?:\\.|[^"\\\n])*)"|'((?:\\.|[^'\\\n])*)'|`((?:\\.|[^`\\$])*)`)/g

const unquote = (text: string) =>
  text.replace(/\\(.)/g, (_, char: string) => (char === "n" ? "\n" : char))

/** Message ids found in `code`, with their 1-based line numbers. */
export function extractCalls(code: string): { id: string; line: number }[] {
  const out: { id: string; line: number }[] = []
  for (const match of code.matchAll(CALL)) {
    const raw = match[1] ?? match[2] ?? match[3] ?? ""
    if (!raw) continue
    const line = code.slice(0, match.index).split("\n").length
    out.push({ id: unquote(raw), line })
  }
  return out
}

export const tCallExtractor = {
  match: (filename: string) => /\.(?:ts|astro|svelte)$/.test(filename),
  extract(
    filename: string,
    code: string,
    onMessageExtracted: (msg: { id: string; message: string; origin: [string, number] }) => void,
  ) {
    for (const { id, line } of extractCalls(code)) {
      onMessageExtracted({ id, message: id, origin: [filename, line] })
    }
  },
}
