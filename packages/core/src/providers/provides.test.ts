import type { WaDatabaseClient } from "@wa/platform"
import { describe, expect, it } from "vitest"
import { ProviderError } from "../contracts/types.ts"
import {
  manifestProvidesSchema,
  nativeProvidesSchema,
  registerPluginProviders,
  validateProvides,
} from "./provides.ts"
import { createProviderRegistry } from "./registry.ts"

const silent = { warn() {} }

describe("manifestProvidesSchema", () => {
  it("accepts a list of contract references within the limit", () => {
    expect(manifestProvidesSchema.parse(["email@1", "booking@2"])).toEqual(["email@1", "booking@2"])
  })

  it("rejects malformed references", () => {
    for (const ref of [
      "email",
      "Email@1",
      "email@0",
      "email@01",
      "email@",
      "email@1@2",
      "email@1a",
    ]) {
      expect(manifestProvidesSchema.safeParse([ref]).success).toBe(false)
    }
  })

  it("rejects duplicates", () => {
    expect(manifestProvidesSchema.safeParse(["email@1", "email@1"]).success).toBe(false)
  })

  it("rejects more than 20 references", () => {
    const refs = Array.from({ length: 21 }, (_, index) => `c${index}@1`)
    expect(manifestProvidesSchema.safeParse(refs).success).toBe(false)
    expect(manifestProvidesSchema.safeParse(refs.slice(0, 20)).success).toBe(true)
  })
})

describe("nativeProvidesSchema", () => {
  it("accepts contract refs mapped to operation functions", () => {
    const parsed = nativeProvidesSchema.safeParse({
      "email@1": { send: async () => ({ id: "1" }) },
    })
    expect(parsed.success).toBe(true)
  })

  it("rejects bad refs and non-function operations", () => {
    expect(
      nativeProvidesSchema.safeParse({ "email@0": { send: async () => ({ id: "1" }) } }).success,
    ).toBe(false)
    expect(nativeProvidesSchema.safeParse({ "email@1": { send: "nope" } }).success).toBe(false)
    expect(
      nativeProvidesSchema.safeParse({ "email@1": { send: async () => ({ id: "1" }) }, bad: {} })
        .success,
    ).toBe(false)
  })
})

describe("validateProvides", () => {
  it("resolves known contracts", () => {
    const registry = createProviderRegistry({ log: silent })
    const [resolved] = validateProvides(registry, ["email@1"])
    expect(resolved?.ref).toBe("email@1")
    expect(resolved?.contract.id).toBe("email")
  })

  it("rejects unknown contracts and unsupported versions with the ref in the message", () => {
    const registry = createProviderRegistry({ log: silent })
    for (const ref of ["nope@1", "email@2", "email@9"]) {
      try {
        validateProvides(registry, [ref])
        throw new Error(`expected ${ref} to be rejected`)
      } catch (error) {
        expect(error).toBeInstanceOf(ProviderError)
        expect((error as ProviderError).code).toBe("CONTRACT_VERSION_UNSUPPORTED")
        expect((error as ProviderError).message).toContain(ref)
      }
    }
  })
})

describe("registerPluginProviders", () => {
  it("fails with CONTRACT_CONFORMANCE_FAILED and writes nothing when output is invalid", async () => {
    const registry = createProviderRegistry({ log: silent })
    const db = {} as WaDatabaseClient
    const error = await registerPluginProviders(registry, db, "broken-smtp", {
      "email@1": {
        async send() {
          return { wrong: true }
        },
      },
    }).catch((reason) => reason)

    expect(error).toBeInstanceOf(ProviderError)
    expect((error as ProviderError).code).toBe("CONTRACT_CONFORMANCE_FAILED")
    expect((error as ProviderError).message).toContain("valid message returns {id}")
    expect(registry.providerIds("email@1")).toEqual(["core-mailer", "core-log-mailer"])
  })

  it("rejects unknown contracts before touching the database", async () => {
    const registry = createProviderRegistry({ log: silent })
    const db = {} as WaDatabaseClient
    await expect(
      registerPluginProviders(registry, db, "plugin", {
        "email@2": { send: async () => ({ id: "1" }) },
      }),
    ).rejects.toMatchObject({ code: "CONTRACT_VERSION_UNSUPPORTED" })
  })
})
