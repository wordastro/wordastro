import { afterEach, describe, expect, it, vi } from "vitest"
import { AUTH_STATUSES, authFields, authSubmitText } from "../auth/view.ts"
import { coreBlocks, createCoreRegistry } from "../core.ts"
import type { BlockNode } from "../document.ts"
import { fromMarkdown } from "../markdown/from-markdown.ts"
import { validateDocument } from "../validate.ts"
import {
  configureDefinitionForms,
  type DefinitionFormBody,
  resolveDefinitionForm,
} from "./definition.ts"
import { FORM_STATUSES, fieldAttrs, formFields } from "./view.ts"

const registry = createCoreRegistry()
const parse = (md: string): BlockNode[] => {
  const result = validateDocument(fromMarkdown(md, registry), registry)
  if (!result.ok) throw new Error(JSON.stringify(result.issues))
  return result.blocks
}

const body: DefinitionFormBody = {
  id: "appointment-request",
  collections: {
    requests: {
      fields: [
        { name: "name", type: "text", required: true },
        { name: "message", type: "textarea", maxLength: 500 },
      ],
    },
    other: { fields: [] },
  },
  actions: { submit: { public: true, steps: [{ validate: "requests" }] } },
}

afterEach(() => {
  configureDefinitionForms(null)
  vi.restoreAllMocks()
})

describe("core/form and core/auth blocks", () => {
  it("registers both core blocks", () => {
    expect(coreBlocks.map((block) => block.name)).toEqual(
      expect.arrayContaining(["core/form", "core/auth"]),
    )
  })

  it("normalises attrs and rejects invalid values", () => {
    const ok = validateDocument(
      [
        { _type: "core/form", attrs: { definition: "appointment-request" } },
        { _type: "core/auth", attrs: {} },
      ],
      registry,
    )
    if (!ok.ok) throw new Error(JSON.stringify(ok.issues))
    expect(ok.blocks[0]?.attrs).toEqual({ definition: "appointment-request", action: "submit" })
    expect(ok.blocks[1]?.attrs).toEqual({ mode: "login" })
    for (const bad of [
      { _type: "core/form", attrs: { definition: "Not A Slug" } },
      { _type: "core/form", attrs: { definition: "x", action: "bad action" } },
      { _type: "core/auth", attrs: { mode: "signup" } },
    ]) {
      expect(validateDocument([bad], registry).ok).toBe(false)
    }
  })

  it("reads inline :::wa attributes and the JSON fence", () => {
    const [form] = parse(':::wa{type="core/form" definition="appointment-request"}\n:::\n')
    expect(form?.attrs).toMatchObject({ definition: "appointment-request", action: "submit" })
    const [inlineAuth] = parse(':::wa{type="core/auth" mode="register"}\n:::\n')
    expect(inlineAuth?.attrs).toMatchObject({ mode: "register" })
    const [fenced] = parse(
      ':::wa{type="core/form"}\n```json\n{"attrs":{"definition":"appointment-request","action":"book"}}\n```\n:::\n',
    )
    expect(fenced?.attrs).toMatchObject({ definition: "appointment-request", action: "book" })
  })
})

describe("resolveDefinitionForm", () => {
  it("finds the collection from the action's validate step", async () => {
    configureDefinitionForms(async (id) => (id === "appointment-request" ? body : null))
    const form = await resolveDefinitionForm("appointment-request", "submit")
    expect(form).toEqual({
      id: "appointment-request",
      action: "submit",
      fields: body.collections.requests?.fields,
    })
    expect(await resolveDefinitionForm("appointment-request", "other")).toBeNull()
    expect(await resolveDefinitionForm("missing", "submit")).toBeNull()
  })

  it("hides admin-only actions", async () => {
    configureDefinitionForms(async () => ({
      ...body,
      actions: { ...body.actions, admin: { steps: [{ validate: "requests" }] } },
    }))
    expect(await resolveDefinitionForm("appointment-request", "admin")).toBeNull()
    expect(await resolveDefinitionForm("appointment-request", "submit")).not.toBeNull()
  })

  it("logs an unknown definition once", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    configureDefinitionForms(async () => null)
    await resolveDefinitionForm("missing-form", "submit")
    await resolveDefinitionForm("missing-form", "submit")
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe("form and auth views", () => {
  it("maps field types to controls and skips hidden fields", () => {
    const views = formFields("appointment-request", [
      { name: "full_name", type: "text", required: true },
      { name: "email", type: "email" },
      { name: "message", type: "textarea" },
      { name: "topic", type: "select", options: ["A", "B"] },
      { name: "consent", type: "checkbox" },
      { name: "secret", type: "hidden" },
      { name: "internal", type: "text", hidden: true },
    ])
    expect(views.map((view) => [view.field.name, view.control, view.inputType])).toEqual([
      ["full_name", "input", "text"],
      ["email", "input", "email"],
      ["message", "textarea", undefined],
      ["topic", "select", undefined],
      ["consent", "checkbox", undefined],
    ])
    expect(views[0]?.label).toBe("Full name")
    expect(fieldAttrs(views[0]!.field)).toMatchObject({ required: true })
  })

  it("has the contract statuses and auth modes", () => {
    expect(FORM_STATUSES.map((item) => item.status)).toEqual([
      "ok",
      "invalid",
      "auth",
      "limited",
      "error",
    ])
    expect(AUTH_STATUSES.map((item) => item.status)).toEqual([
      "registered",
      "closed",
      "exists",
      "invalid",
      "signed-in",
      "signed-out",
      "limited",
      "error",
    ])
    expect(authFields("register").map((field) => field.name)).toEqual(["name", "email", "password"])
    expect(authFields("register").at(-1)).toMatchObject({
      minlength: 8,
      autocomplete: "new-password",
    })
    expect(authFields("login").map((field) => field.name)).toEqual(["email", "password"])
    expect(authFields("logout")).toEqual([])
    expect(authSubmitText("register")).toBe("Create account")
  })
})
