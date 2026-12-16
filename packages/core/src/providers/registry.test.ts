import type { Platform } from "@wa/platform"
import { describe, expect, it } from "vitest"
import { z } from "zod"
import { defineContract, ProviderError } from "../contracts/index.ts"
import { createProviderRegistry, type ProviderRegistry } from "./registry.ts"

interface FakeOptions {
  sent: unknown[]
  optionValue?: unknown
}

interface FakeState extends FakeOptions {
  selects: number
}

function fakePlatform(options: FakeState): Platform {
  const row = options.optionValue === undefined ? [] : [{ value: options.optionValue }]
  const db = {
    client: {
      select: () => {
        options.selects += 1
        return {
          from: () => ({
            where: () => ({
              limit: async () => row,
            }),
          }),
        }
      },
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

function state(optionValue?: unknown): FakeState {
  return { sent: [], selects: 0, ...(optionValue === undefined ? {} : { optionValue }) }
}

describe("provider registry", () => {
  it("uses the built-in core-mailer by default", async () => {
    const fake = state()
    const registry = createProviderRegistry({ log: silent })
    const binding = registry.bind(fakePlatform(fake))
    const result = await binding.providers.email.send({ to: "a@example.com", subject: "Hi" })
    expect(result).toEqual({ id: "sent-1" })
    expect(fake.sent).toHaveLength(1)
    expect(await binding.active("email")).toBe("core-mailer")
  })

  it("selects the provider from the provider:<contract>@<version> option", async () => {
    const fake = state("acme-mail")
    const registry = createProviderRegistry({ log: silent })
    const binding = registry.bind(fakePlatform(fake))
    const seen: unknown[] = []
    registry.register("email@1", "acme-mail", {
      async send(input) {
        seen.push(input)
        return { id: "acme-1" }
      },
    })
    const result = await binding.providers.email.send({ to: "a@example.com", subject: "Hi" })
    expect(result).toEqual({ id: "acme-1" })
    expect(seen).toHaveLength(1)
    expect(fake.sent).toHaveLength(0)
  })

  it("fails with PROVIDER_UNAVAILABLE when the selected provider is missing", async () => {
    const registry = createProviderRegistry({ log: silent })
    const binding = registry.bind(fakePlatform(state("missing")))
    const error = await binding.providers.email
      .send({ to: "a@example.com", subject: "Hi" })
      .catch((reason) => reason)
    expect(error).toBeInstanceOf(ProviderError)
    expect((error as ProviderError).code).toBe("PROVIDER_UNAVAILABLE")
  })

  it("accepts 10 calls per request and rejects the 11th", async () => {
    const registry = createProviderRegistry({ log: silent })
    const binding = registry.bind(fakePlatform(state()))
    for (let index = 0; index < 10; index += 1) {
      await binding.providers.email.send({ to: "a@example.com", subject: `Hi ${index}` })
    }
    const error = await binding.providers.email
      .send({ to: "a@example.com", subject: "Hi 10" })
      .catch((reason) => reason)
    expect(error).toBeInstanceOf(ProviderError)
    expect((error as ProviderError).code).toBe("PROVIDER_CALL_LIMIT")
  })

  it("gives two requests separate call counters", async () => {
    const registry = createProviderRegistry({ log: silent })
    const platform = fakePlatform(state())
    const first = registry.bind(platform)
    for (let index = 0; index < 10; index += 1) {
      await first.providers.email.send({ to: "a@example.com", subject: `Hi ${index}` })
    }
    const second = registry.bind(platform)
    const result = await second.providers.email.send({ to: "a@example.com", subject: "Next" })
    expect(result).toEqual({ id: "sent-11" })
  })

  it("reads the selection option once per request and caches it", async () => {
    const fake = state("acme-mail")
    const registry = createProviderRegistry({ log: silent })
    registry.register("email@1", "acme-mail", { send: async () => ({ id: "acme-1" }) })
    const binding = registry.bind(fakePlatform(fake))
    await binding.providers.email.send({ to: "a@example.com", subject: "One" })
    await binding.providers.email.send({ to: "a@example.com", subject: "Two" })
    expect(await binding.active("email")).toBe("acme-mail")
    expect(fake.selects).toBe(1)

    const next = registry.bind(fakePlatform(fake))
    await next.providers.email.send({ to: "a@example.com", subject: "Three" })
    expect(fake.selects).toBe(2)
  })

  it("rejects an output that does not match the contract schema", async () => {
    const registry = createProviderRegistry({ log: silent })
    const binding = registry.bind(fakePlatform(state("broken")))
    registry.register("email@1", "broken", { send: async () => ({ wrong: true }) })
    const error = await binding.providers.email
      .send({ to: "a@example.com", subject: "Hi" })
      .catch((reason) => reason)
    expect(error).toBeInstanceOf(ProviderError)
    expect((error as ProviderError).code).toBe("PROVIDER_BAD_RESPONSE")
  })

  it("validates input with zod before resolving a provider", async () => {
    const fake = state()
    const registry = createProviderRegistry({ log: silent })
    const binding = registry.bind(fakePlatform(fake))
    await expect(binding.providers.email.send({ to: "a@example.com" } as never)).rejects.toThrow()
    expect(fake.sent).toHaveLength(0)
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
    const binding = registry.bind()
    const providers = binding.providers as unknown as {
      analytics: { ping(input: string): Promise<unknown> }
    }
    await expect(providers.analytics.ping("x")).resolves.toBeUndefined()
  })

  it("lists registered provider ids including the built-in default", () => {
    const registry: ProviderRegistry = createProviderRegistry({ log: silent })
    registry.register("email@1", "acme-mail", { send: async () => ({ id: "1" }) })
    expect(registry.providerIds("email@1")).toEqual(["acme-mail", "core-mailer", "core-log-mailer"])
  })
})
