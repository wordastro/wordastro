import type { MailMessage, Platform } from "@wa/platform"
import { describe, expect, it } from "vitest"
import { conformanceCases, runConformance } from "./conformance.ts"
import { emailContract } from "./email.ts"

function fakePlatform(): { platform: Platform; sent: MailMessage[] } {
  const sent: MailMessage[] = []
  const platform = {
    mailer: {
      async send(message: MailMessage) {
        sent.push(message)
        return { id: `sent-${sent.length}` }
      },
    },
  } as unknown as Platform
  return { platform, sent }
}

describe("runConformance", () => {
  it("passes the built-in core-mailer over the platform test mailer", async () => {
    const { platform, sent } = fakePlatform()
    const impl = { send: (input: unknown) => platform.mailer.send(input as MailMessage) }
    const result = await runConformance(emailContract, impl)
    expect(result).toEqual({ ok: true, failures: [] })
    expect(sent).toHaveLength(conformanceCases(emailContract).length)
  })

  it("catches an invalid output", async () => {
    const result = await runConformance(emailContract, {
      send: async () => ({ wrong: true }) as never,
    })
    expect(result.ok).toBe(false)
    expect(result.failures).toHaveLength(conformanceCases(emailContract).length)
    expect(result.failures[0]?.message).toContain("Invalid output")
  })

  it("catches a missing operation", async () => {
    const result = await runConformance(emailContract, {})
    expect(result.ok).toBe(false)
    expect(result.failures[0]?.message).toContain("Missing operation")
  })
})
