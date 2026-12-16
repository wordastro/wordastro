import { describe, expect, it } from "vitest"
import { definitionBodySchema, MAX_DEFINITION_BYTES } from "./schema.ts"

function body(overrides: Record<string, unknown> = {}) {
  return {
    id: "contact-form",
    name: "Contact Form",
    version: 1,
    collections: {
      entries: {
        fields: [{ name: "email", type: "email", required: true }],
      },
    },
    actions: { submit: { public: true, steps: [{ respond: { ok: true } }] } },
    ...overrides,
  }
}

describe("definition body schema", () => {
  it("accepts the fixture shape", () => {
    expect(definitionBodySchema.safeParse(body()).success).toBe(true)
  })

  it("rejects unknown step types", () => {
    const result = definitionBodySchema.safeParse(
      body({ actions: { submit: { steps: [{ eval: "process.exit()" }] } } }),
    )
    expect(result.success).toBe(false)
  })

  it("rejects bodies over 256 KB", () => {
    const big = "x".repeat(MAX_DEFINITION_BYTES + 1)
    const result = definitionBodySchema.safeParse(
      body({
        collections: {
          entries: { fields: [{ name: "note", type: "text", maxLength: big.length }] },
        },
        actions: { submit: { steps: [{ emit: big.slice(0, 100) }, { respond: { big } }] } },
      }),
    )
    expect(result.success).toBe(false)
  })

  it("rejects invalid regex patterns and patterns longer than 200 chars", () => {
    const bad = definitionBodySchema.safeParse(
      body({
        collections: { entries: { fields: [{ name: "code", type: "text", pattern: "(" }] } },
      }),
    )
    expect(bad.success).toBe(false)
    const long = definitionBodySchema.safeParse(
      body({
        collections: {
          entries: { fields: [{ name: "code", type: "text", pattern: "a".repeat(201) }] },
        },
      }),
    )
    expect(long.success).toBe(false)
  })

  it("rejects templated email recipients", () => {
    for (const key of ["to", "cc", "bcc"]) {
      for (const value of ["{{input.email}}", "$.input.email"]) {
        const result = definitionBodySchema.safeParse(
          body({
            actions: {
              submit: {
                public: true,
                steps: [{ call: "email.send", input: { [key]: value, subject: "x" } }],
              },
            },
          }),
        )
        expect(result.success).toBe(false)
      }
    }
    const literal = definitionBodySchema.safeParse(
      body({
        actions: {
          submit: {
            public: true,
            steps: [{ call: "email.send", input: { to: "owner@example.com", subject: "x" } }],
          },
        },
      }),
    )
    expect(literal.success).toBe(true)
  })

  it("rejects templated recipient arrays and non-string recipients", () => {
    for (const key of ["to", "cc", "bcc"]) {
      for (const value of [
        ["{{input.email}}"],
        ["$.input.email"],
        { email: "owner@example.com" },
        42,
        [["owner@example.com"]],
      ]) {
        const result = definitionBodySchema.safeParse(
          body({
            actions: {
              submit: {
                public: true,
                steps: [{ call: "email.send", input: { [key]: value, subject: "x" } }],
              },
            },
          }),
        )
        expect(result.success).toBe(false)
      }
      const literalArray = definitionBodySchema.safeParse(
        body({
          actions: {
            submit: {
              public: true,
              steps: [{ call: "email.send", input: { [key]: ["a@example.com"], subject: "x" } }],
            },
          },
        }),
      )
      expect(literalArray.success).toBe(true)
    }
  })

  it("accepts public/member access and keeps legacy public: true", () => {
    expect(definitionBodySchema.safeParse(body()).success).toBe(true)
    expect(
      definitionBodySchema.safeParse(
        body({ actions: { submit: { access: "public", steps: [{ respond: { ok: true } }] } } }),
      ).success,
    ).toBe(true)
    expect(
      definitionBodySchema.safeParse(
        body({ actions: { submit: { access: "member", steps: [{ respond: { ok: true } }] } } }),
      ).success,
    ).toBe(true)
    expect(
      definitionBodySchema.safeParse(
        body({ actions: { submit: { access: "admin", steps: [{ respond: { ok: true } }] } } }),
      ).success,
    ).toBe(false)
  })

  it("rejects query limits over 50", () => {
    const result = definitionBodySchema.safeParse(
      body({ actions: { submit: { steps: [{ query: "entries", limit: 51 }] } } }),
    )
    expect(result.success).toBe(false)
  })

  it("accepts up to five flows whose steps call known core operations", () => {
    const flow = {
      flow: "notify.admin@1",
      on: "record.created",
      steps: [{ call: "email.send", input: { to: "owner@example.com", subject: "Hi" } }],
    }
    expect(definitionBodySchema.safeParse(body({ flows: [flow] })).success).toBe(true)
    expect(definitionBodySchema.safeParse(body({ flows: Array(5).fill(flow) })).success).toBe(true)
    expect(definitionBodySchema.safeParse(body({ flows: Array(6).fill(flow) })).success).toBe(false)
  })

  it("rejects flow steps that do not name a core contract operation", () => {
    for (const call of ["fake.send", "email.unknown", "email@2.send"]) {
      const result = definitionBodySchema.safeParse(
        body({
          flows: [
            {
              flow: "notify.admin@1",
              on: "record.created",
              steps: [{ call, input: {} }],
            },
          ],
        }),
      )
      expect(result.success).toBe(false)
    }
  })
})
