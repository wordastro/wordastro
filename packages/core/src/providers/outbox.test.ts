import { describe, expect, it } from "vitest"
import { backoffMinutes, PROVIDER_BACKOFF_MINUTES, providerHook, providerJobRow } from "./outbox.ts"

describe("provider outbox helpers", () => {
  it("builds the provider hook name", () => {
    expect(providerHook("email@1", "send")).toBe("provider:email@1.send")
  })

  it("uses the configured backoff schedule and clamps later attempts", () => {
    expect(PROVIDER_BACKOFF_MINUTES).toEqual([1, 5, 15, 60, 240])
    expect([1, 2, 3, 4, 5, 6].map(backoffMinutes)).toEqual([1, 5, 15, 60, 240, 240])
    expect(backoffMinutes(0)).toBe(1)
  })

  it("creates a queued insert row with the contract hook and idempotency key", () => {
    const row = providerJobRow({
      ref: "email@1",
      op: "send",
      input: { to: "a@example.com", subject: "Hi" },
      idempotencyKey: "event-1:send",
      flowId: "flow-1",
    })
    expect(row).toMatchObject({
      hook: "provider:email@1.send",
      args: { input: { to: "a@example.com", subject: "Hi" } },
      status: "queued",
      attempts: 0,
      idempotencyKey: "event-1:send",
      flowId: "flow-1",
      claimedBy: null,
      claimedAt: null,
      lastError: null,
    })
    expect(typeof row.id).toBe("string")
    expect(row.scheduledAt).toBe(row.createdAt)
  })
})
