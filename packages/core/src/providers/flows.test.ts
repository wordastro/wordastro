import { describe, expect, it } from "vitest"
import { flowDefinitionSchema, parseFlowCall, resolveFlowInput, resolvePath } from "./flows.ts"

const valid = {
  flow: "rental.confirm@1",
  on: "booking.confirmed",
  steps: [
    { call: "payment.charge", input: { amount: "$.deposit" }, compensate: "payment.refund" },
    { call: "email.send", input: { template: "booking-confirmed" } },
  ],
}

describe("flow definition", () => {
  it("accepts the documented definition and optional contract version", () => {
    expect(flowDefinitionSchema.parse(valid).steps).toHaveLength(2)
    expect(parseFlowCall("payment.charge")).toEqual({ ref: "payment@1", op: "charge" })
    expect(parseFlowCall("payment@2.refund")).toEqual({ ref: "payment@2", op: "refund" })
  })

  it("rejects malformed call references", () => {
    for (const call of ["payment", "payment.", "Payment.charge", "payment@x.charge", ".charge"]) {
      expect(parseFlowCall(call)).toBeNull()
      expect(() => flowDefinitionSchema.parse({ ...valid, steps: [{ call, input: {} }] })).toThrow()
    }
  })

  it("rejects more than ten steps", () => {
    const steps = Array.from({ length: 11 }, () => ({ call: "email.send", input: {} }))
    expect(() => flowDefinitionSchema.parse({ ...valid, steps })).toThrow()
  })

  it("resolves dot paths without evaluating code", () => {
    const data = { deposit: 50, nested: { value: "ok" }, list: [{ id: "a" }] }
    expect(resolvePath("deposit", data)).toBe(50)
    expect(resolvePath("nested.value", data)).toBe("ok")
    expect(resolvePath("list.0.id", data)).toBe("a")
    expect(resolvePath("__proto__.polluted", data)).toBeUndefined()
    expect(resolvePath("constructor.name", data)).toBeUndefined()
    expect(resolvePath("missing.value", data)).toBeUndefined()
    expect(
      resolveFlowInput({ amount: "$.deposit", nested: { v: "$.nested.value" } }, data),
    ).toEqual({
      amount: 50,
      nested: { v: "ok" },
    })
  })
})
