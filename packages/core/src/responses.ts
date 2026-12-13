import type { Context } from "hono"

/** Standard success envelope: `{ success: true, data }` (docs/01 §5). */
export function ok<T>(c: Context, data: T, status = 200): Response {
  return c.json({ success: true, data }, status as 200)
}

export interface ErrorBody {
  code: string
  message: string
  /** Per-field messages for validation errors (docs/13 §2). */
  fields?: Record<string, string>
}

/** Standard error envelope: `{ success: false, error: { code, message, fields? } }`. */
export function fail(c: Context, status: number, body: ErrorBody): Response {
  return c.json({ success: false, error: body }, status as 400)
}
