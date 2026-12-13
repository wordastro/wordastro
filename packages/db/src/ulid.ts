const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

/** Crockford base32 ULID: 10 time characters plus 16 random characters. */
export function ulid(now: number = Date.now()): string {
  let time = ""
  let value = Math.floor(now)
  for (let index = 0; index < 10; index += 1) {
    time = ALPHABET.charAt(value % 32) + time
    value = Math.floor(value / 32)
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  let random = ""
  for (let index = 0; index < 16; index += 1) {
    random += ALPHABET.charAt((bytes[index] ?? 0) % 32)
  }
  return time + random
}

export function nowIso(): string {
  return new Date().toISOString()
}
