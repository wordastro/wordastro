// Conditional field logic for the entry Post tab (docs/11 §7). Mirrors the server evaluator so
// fields hide and show as their controlling controls change.

export function visibleWith(conditional: unknown, read: (slug: string) => unknown): boolean {
  if (conditional === false || conditional === null || conditional === undefined) return true
  if (!Array.isArray(conditional) || conditional.length === 0) return true
  const groups = Array.isArray(conditional[0])
    ? (conditional as Record<string, unknown>[][])
    : [conditional as Record<string, unknown>[]]
  const matches = (rule: Record<string, unknown>): boolean => {
    const rawField = String(rule.field ?? "")
    const slug = rawField.startsWith("field_") ? rawField.slice("field_".length) : rawField
    const actual = read(slug)
    const expected = rule.value
    const text = (value: unknown) => (value === undefined || value === null ? "" : String(value))
    const isEmpty = (value: unknown) =>
      value === undefined ||
      value === null ||
      value === "" ||
      value === false ||
      (Array.isArray(value) && value.length === 0)
    switch (String(rule.operator ?? "==")) {
      case "==":
        if (Array.isArray(actual)) return actual.map(String).includes(text(expected))
        if (typeof actual === "boolean") {
          return (
            actual ===
            (expected === true || expected === "true" || expected === "1" || expected === 1)
          )
        }
        return text(actual) === text(expected)
      case "!=":
        return !matches({ ...rule, operator: "==" })
      case "==empty":
        return isEmpty(actual)
      case "!=empty":
        return !isEmpty(actual)
      case "==contains":
        if (Array.isArray(actual)) return actual.map(String).includes(text(expected))
        return text(actual).toLowerCase().includes(text(expected).toLowerCase())
      case "!=contains":
        return !matches({ ...rule, operator: "==contains" })
      case "==pattern": {
        const pattern = text(expected)
        if (!pattern || pattern.length > 200) return false
        try {
          return new RegExp(pattern).test(text(actual))
        } catch {
          return false
        }
      }
      case ">": {
        const left = Number(actual)
        const right = Number(expected)
        return Number.isFinite(left) && Number.isFinite(right) && left > right
      }
      case "<": {
        const left = Number(actual)
        const right = Number(expected)
        return Number.isFinite(left) && Number.isFinite(right) && left < right
      }
      default:
        return true
    }
  }
  return groups.some((group) =>
    group.every((rule) => !rule || typeof rule !== "object" || matches(rule)),
  )
}
