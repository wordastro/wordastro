// Interpreting special hook results (docs/10 sandbox/04 §5.3, §5.4).

/** Native handlers throw this to reject a save with a message for the editor. */
export class ContentSaveRejectedError extends Error {
  /** Filled in by the engine with the rejecting plugin. */
  pluginId?: string

  readonly reason: string

  constructor(reason: string) {
    super(reason)
    this.reason = reason
  }
}

/** Reasons are 1-500 plain text characters. */
export function validReason(reason: unknown): reason is string {
  return typeof reason === "string" && reason.trim().length > 0 && reason.length <= 500
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function isSandboxEnvelope(value: unknown): value is Record<string, unknown> {
  return (
    isRecord(value) &&
    (value.__waSandboxHookResult === true || value.__emdashSandboxHookResult === true)
  )
}

export type SaveOutcome =
  | { kind: "content"; content: Record<string, unknown> }
  | { kind: "keep" }
  | { kind: "rejected"; reason: string }
  | { kind: "invalid" }

/** `content:beforeSave` result: modified content, `void`, or a `SAVE_REJECTED` envelope. */
export function readSaveResult(result: unknown): SaveOutcome {
  if (result === undefined || result === null) return { kind: "keep" }
  if (isSandboxEnvelope(result)) {
    const error = isRecord(result.error) ? result.error : null
    if (result.version === 1 && error?.code === "SAVE_REJECTED" && validReason(error.reason)) {
      return { kind: "rejected", reason: error.reason }
    }
    return { kind: "invalid" }
  }
  if (isRecord(result)) return { kind: "content", content: result }
  return { kind: "invalid" }
}

export type PolicyOutcome =
  | { kind: "allow" }
  | { kind: "cancel"; reason: string }
  | { kind: "invalid" }

/** Policy hook result: `void` allows, `{ cancel: true, reason }` rejects, anything else is invalid. */
export function readPolicyResult(result: unknown): PolicyOutcome {
  if (result === undefined || result === null) return { kind: "allow" }
  if (isRecord(result) && result.cancel === true && validReason(result.reason)) {
    return { kind: "cancel", reason: result.reason }
  }
  return { kind: "invalid" }
}
