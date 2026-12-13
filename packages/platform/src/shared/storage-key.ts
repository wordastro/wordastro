/** Normalizes a storage key: drops a leading `/` and empty, `.` or `..` segments. */
export function normalizeStorageKey(key: string): string {
  const parts = key
    .replace(/\\/g, "/")
    .split("/")
    .filter((part) => part.length > 0 && part !== "." && part !== "..")
  const normalized = parts.join("/")
  if (normalized.length === 0) throw new Error("invalid storage key")
  return normalized
}
