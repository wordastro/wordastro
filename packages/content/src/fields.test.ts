import { describe, expect, it } from "vitest"
import type { WaEntry } from "./entry.ts"
import { colorClass, getField, getFields } from "./fields.ts"

const entry = {
  id: "hello",
  data: {
    title: "Hello",
    starts_at: "2026-05-01T10:00:00.000Z",
    price: 12,
    fields: { nested_value: "nested" },
  },
} as unknown as WaEntry

describe("custom field helpers", () => {
  it("reads flat and nested values and returns undefined when absent", () => {
    expect(getField(entry, "price")).toBe(12)
    expect(getField(entry, "nested_value")).toBe("nested")
    expect(getField(entry, "missing")).toBeUndefined()
    expect(getField(null, "price")).toBeUndefined()
    expect(getFields(entry)).toMatchObject({ title: "Hello", price: 12 })
  })

  it("maps palette tokens and hex colors to Tailwind utilities", () => {
    expect(colorClass("primary")).toBe("bg-primary")
    expect(colorClass("#1e40af", "text")).toBe("text-[#1e40af]")
    expect(colorClass("not a color;", "border")).toBe("")
  })
})
