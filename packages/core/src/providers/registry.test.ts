import type { Platform } from "@wa/platform"
import { describe, expect, it } from "vitest"
import { z } from "zod"
import { defineContract, ProviderError } from "../contracts/index.ts"
import { createProviderRegistry, type ProviderRegistry } from "./registry.ts"

interface FakeOptions {
  sent: unknown[]
  optionValue?: unknown
}

function fakePlatform(options: FakeOptions): Platform {
  const row = options.optionValue === undefined ? [] : [{ value: options.optionValue }]
  const db = {
    client: {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => row,
          }),
        }),
      }),
    },
  }
  return {
    mailer: {
      async send(message: unknown) {
        options.sent.push(message)
        return { id: `sent-${options.sent.length}` }
      },
    },
    db,
  } as unknown as Platform
}

const silent = { warn() {} }

describe("provider registry", () => {
  it("uses the built-in core-mailer by default", async () => {
    const state: FakeOptions = { sent: [] }
    const registry = createProviderRegistry({ platform: fakePlatform(state), log: silent })
    const result = await registry.providers.email.send({ to: "a@example.com", subject: "Hi" })
    expect(result).toEqual({ id: "sent-1" })
    expect(state.sent).toHaveLength(1)
    expect(await registry.active("email")).toBe("core-mailer")
  })

  it("selects the provider from the provider:<contract> option", async () => {
    const state: FakeOptions = { sent: [], optionValue: "acme-mail" }
    const registry = createProviderRegistry({ platform: fakePlatform(state), log: silent })
    const seen: unknown[] = []
    registry.register("email@1", "acme-mail", {
      async send(input) {
        seen.push(input)
        return { id: "acme-1" }
      },
    })
    const result = await registry.providers.email.send({ to: "a@example.com", subject: "Hi" })
    expect(result).toEqual({ id: "acme-1" })
    expect(seen).toHaveLength(1)
    expect(state.sent).toHaveLength(0)
  })

  it("fails with PROVIDER_UNAVAILABLE when the selected provider is missing", async () => {
    const state: FakeOptions = { sent: [], optionValue: "missing" }
    const registry = createProviderRegistry({ platform: fakePlatform(state), log: silent })
    const error = await registry.providers.email
      .send({ to: "a@example.com", subject: "Hi" })
      .catch((reason) => reason)
    expect(error).toBeInstanceOf(ProviderError)
    expect((error as ProviderError).code).toBe("PROVIDER_UNAVAILABLE")
  })

  it("accepts 10 calls per request and rejects the 11th", async () => {
    const state: FakeOptions = { sent: [] }
    const registry = createProviderRegistry({ platform: fakePlatform(state), log: silent })
    for (let index = 0; index < 10; index += 1) {
      await registry.providers.email.send({ to: "a@example.com", subject: `Hi ${index}` })
    }
    const error = await registry.providers.email
      .send({ to: "a@example.com", subject: "Hi 10" })
      .catch((reason) => reason)
    expect(error).toBeInstanceOf(ProviderError)
    expect((error as ProviderError).code).toBe("PROVIDER_CALL_LIMIT")
  })

  it("rejects an output that does not match the contract schema", async () => {
    const state: FakeOptions = { sent: [], optionValue: "broken" }
    const registry: ProviderRegistry = createProviderRegistry({
      platform: fakePlatform(state),
      log: silent,
    })
    registry.register("email@1", "broken", { send: async () => ({ wrong: true }) })
    const error = await registry.providers.email
      .send({ to: "a@example.com", subject: "Hi" })
      .catch((reason) => reason)
    expect(error).toBeInstanceOf(ProviderError)
    expect((error as ProviderError).code).toBe("PROVIDER_BAD_RESPONSE")
  })

  it("validates input with zod before resolving a provider", async () => {
    const state: FakeOptions = { sent: [] }
    const registry = createProviderRegistry({ platform: fakePlatform(state), log: silent })
    await expect(registry.providers.email.send({ to: "a@example.com" } as never)).rejects.toThrow()
    expect(state.sent).toHaveLength(0)
  })

  it("rejects unknown contract versions with CONTRACT_VERSION_UNSUPPORTED", () => {
    const registry = createProviderRegistry()
    expect(() => registry.register("email@2", "x", { send: async () => ({ id: "1" }) })).toThrow(
      /CONTRACT_VERSION_UNSUPPORTED|Unsupported version/,
    )
    try {
      registry.register("email@2", "x", { send: async () => ({ id: "1" }) })
    } catch (error) {
      expect((error as ProviderError).code).toBe("CONTRACT_VERSION_UNSUPPORTED")
    }
  })

  it("reads failMode from the contract and skips open contracts", async () => {
    const open = defineContract({
      id: "analytics",
      version: 1,
      mode: "fanout",
      failMode: "open",
      operations: { ping: { input: z.string(), output: z.string() } },
    })
    const registry = createProviderRegistry({ contracts: [open], log: silent })
    expect(registry.contract("analytics")?.failMode).toBe("open")
    const providers = registry.providers as unknown as {
      analytics: { ping(input: string): Promise<unknown> }
    }
    await expect(providers.analytics.ping("x")).resolves.toBeUndefined()
  })
})
