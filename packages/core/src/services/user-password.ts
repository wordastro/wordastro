// Server-side password strength rule for new and changed passwords (docs/04 §6 `pass1`).

/** Better Auth's own limits; longer input is rejected before hashing. */
export const PASSWORD_MAX_LENGTH = 128

/**
 * Returns why `password` is too weak, or null. At least 8 characters; under 16 it also needs
 * three of lower case, upper case, digits and symbols. It may not contain the user's name parts.
 * shortcut: no dictionary check (zxcvbn-style); add one when a dependency is acceptable.
 */
export function passwordProblem(password: string, personal: string[] = []): string | null {
  if (password.length < 8) return "Use at least 8 characters."
  if (password.length > PASSWORD_MAX_LENGTH) return "Use at most 128 characters."
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((re) => re.test(password))
  if (password.length < 16 && classes.length < 3) {
    return "Use 16 or more characters, or mix upper case, lower case, digits and symbols."
  }
  const lower = password.toLowerCase()
  const parts = personal.flatMap((value) => value.toLowerCase().split(/[@\s._-]+/))
  if (parts.some((part) => part.length >= 4 && lower.includes(part))) {
    return "Do not use your username, name or email address in the password."
  }
  return null
}
