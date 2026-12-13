/** Resolves a comma-separated key list left to right (active first). */
export function parseKeyList(value: string | undefined | null): string[] {
  if (!value) return []
  return value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}
