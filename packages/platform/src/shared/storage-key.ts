/** Anahtarı güvenli hale getirir: baştaki `/`, boş ve `.`/`..` parçaları atılır. */
export function normalizeStorageKey(key: string): string {
  const parts = key
    .replace(/\\/g, "/")
    .split("/")
    .filter((part) => part.length > 0 && part !== "." && part !== "..")
  const normalized = parts.join("/")
  if (normalized.length === 0) throw new Error("geçersiz depolama anahtarı")
  return normalized
}
