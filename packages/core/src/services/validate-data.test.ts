import type { Field } from "@wa/db/schema"
import { describe, expect, it } from "vitest"
import { ServiceError } from "./context.ts"
import { validateData } from "./validate-data.ts"

const field = (slug: string, type: string, extra: Partial<Field> = {}): Field =>
  ({
    id: slug,
    collectionId: "c1",
    owner: null,
    groupId: null,
    slug,
    label: slug,
    instructions: null,
    type,
    required: false,
    unique: false,
    defaultValue: null,
    validation: null,
    widget: null,
    options: null,
    conditional: null,
    searchable: false,
    indexed: false,
    translatable: true,
    sortOrder: 0,
    wrapper: null,
    createdAt: "",
    updatedAt: "",
    ...extra,
  }) as Field

const errorFields = (fields: Field[], data: Record<string, unknown>) => {
  try {
    validateData(fields, data)
    return {}
  } catch (error) {
    if (!(error instanceof ServiceError)) throw error
    return error.fields ?? {}
  }
}

describe("validateData custom field types", () => {
  it("validates choice, boolean and date/time types", () => {
    const fields = [
      field("size", "select", { validation: { options: ["small", "large"] } }),
      field("spicy", "trueFalse"),
      field("day", "datePicker"),
      field("at", "timePicker"),
      field("color", "colorPicker"),
      field("mail", "email"),
      field("rank", "range", { validation: { min: 0, max: 5 } }),
      field("tags", "checkbox", { validation: { options: ["a", "b"] } }),
      field("cta", "link"),
      field("group", "group"),
    ]
    expect(
      errorFields(fields, {
        size: "large",
        spicy: true,
        day: "2026-12-15",
        at: "09:30",
        color: "#aabbcc",
        mail: "a@example.com",
        rank: 3,
        tags: ["a"],
        cta: { url: "https://example.com", title: "Go" },
        group: { name: "x" },
      }),
    ).toEqual({})
    expect(
      errorFields(fields, {
        size: "huge",
        spicy: "yes",
        day: "15/12/2026",
        at: "9am",
        color: "red",
        mail: "nope",
        rank: 9,
        tags: "a",
        cta: "javascript:void(0)",
        group: [],
      }),
    ).toEqual({
      size: expect.any(String),
      spicy: expect.any(String),
      day: expect.any(String),
      at: expect.any(String),
      color: expect.any(String),
      mail: expect.any(String),
      rank: expect.any(String),
      tags: expect.any(String),
      cta: expect.any(String),
      group: expect.any(String),
    })
  })
})
