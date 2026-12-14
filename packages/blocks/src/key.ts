// Block `_key`: nanoid-style, 8 URL-safe characters (docs/07 §2).
const ALPHABET = "useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict"

export const KEY_PATTERN = /^[A-Za-z0-9_-]{1,32}$/

export function newKey(size = 8): string {
  const bytes = crypto.getRandomValues(new Uint8Array(size))
  let key = ""
  for (const byte of bytes) key += ALPHABET[byte & 63]
  return key
}
