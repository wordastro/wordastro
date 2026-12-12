/** Virgülle ayrılmış anahtar listesini soldan sağa (aktif ilk) çözer. */
export function parseKeyList(value: string | undefined | null): string[] {
  if (!value) return []
  return value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}
