import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { transform } from "@astrojs/compiler-rs"
import { experimental_AstroContainer } from "astro/container"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import type { BlockNode } from "../document.ts"
import { configureDefinitionForms, type DefinitionFormBody } from "./definition.ts"

const OUT = new URL("../../node_modules/.cache/form-render/", import.meta.url)
const cachePath = (name: string) => fileURLToPath(new URL(name, OUT))
const SRC = fileURLToPath(new URL("./", import.meta.url))

const STUBS: Record<string, string> = {
  Field: "<div><slot /></div>",
  FieldGroup: "<div><slot /></div>",
  FieldLabel: "<label for={Astro.props.for}><slot /></label>",
  Input: "<input {...Astro.props} />",
  Textarea: "<textarea {...Astro.props}><slot /></textarea>",
  NativeSelect: "<select {...Astro.props}><slot /></select>",
  NativeSelectOption: "<option {...Astro.props}><slot /></option>",
  Checkbox: '<label><input type="checkbox" {...Astro.props} /><slot /></label>',
  Button: "<button {...Astro.props}><slot /></button>",
  Alert:
    '<div role="alert" id={Astro.props.id} data-variant={Astro.props.variant} class={Astro.props.class}><slot /></div>',
}

const UI_MODULES: Record<string, string[]> = {
  field: ["Field", "FieldGroup", "FieldLabel"],
  input: ["Input"],
  textarea: ["Textarea"],
  "native-select": ["NativeSelect", "NativeSelectOption"],
  checkbox: ["Checkbox"],
  button: ["Button"],
  alert: ["Alert"],
}

function compile(source: string, filename: string): string {
  const { code } = transform(source, {
    filename,
    internalURL: "astro/compiler-runtime",
    resolvePath: (specifier) => specifier,
  })
  return code.replaceAll('from "@wa/ui/components/', 'from "./ui-')
}

type RenderComponent = Parameters<experimental_AstroContainer["renderToString"]>[0]
let Form: RenderComponent
let Auth: RenderComponent
let container: experimental_AstroContainer
const formBody: DefinitionFormBody = {
  id: "appointment-request",
  collections: {
    requests: {
      fields: [
        { name: "full_name", type: "text", required: true, minLength: 2, maxLength: 80 },
        { name: "email", type: "email", required: true },
        { name: "website", type: "url", pattern: "https://.*" },
        { name: "phone", type: "tel" },
        { name: "seats", type: "number", min: 1, max: 10 },
        { name: "message", type: "textarea", required: true, maxLength: 500 },
        { name: "topic", type: "select", required: true, options: ["General", "Booking"] },
        { name: "consent", type: "checkbox", required: true },
        { name: "secret", type: "hidden" },
        { name: "internal", type: "text", hidden: true },
      ],
    },
  },
  actions: {
    submit: { public: true, steps: [{ validate: "requests" }] },
  },
}

const formBlock = (attrs: Record<string, unknown>): BlockNode => ({
  _type: "core/form",
  _key: "f1",
  _version: 1,
  attrs,
})

beforeAll(async () => {
  mkdirSync(OUT, { recursive: true })
  for (const [name, source] of Object.entries(STUBS)) {
    writeFileSync(cachePath(`stub-${name}.ts`), compile(source, `/stubs/${name}.astro`))
  }
  for (const [moduleName, components] of Object.entries(UI_MODULES)) {
    const lines = components.map((name) => `export { default as ${name} } from "./stub-${name}.ts"`)
    writeFileSync(cachePath(`ui-${moduleName}.ts`), `${lines.join("\n")}\n`)
  }
  writeFileSync(
    cachePath("Form.ts"),
    compile(readFileSync(`${SRC}Render.astro`, "utf8"), "/packages/blocks/src/form/Render.astro")
      .replaceAll('from "./definition.ts"', 'from "../../../src/form/definition.ts"')
      .replaceAll('from "./view.ts"', 'from "../../../src/form/view.ts"'),
  )
  writeFileSync(
    cachePath("Auth.ts"),
    compile(
      readFileSync(`${SRC}../auth/Render.astro`, "utf8"),
      "/packages/blocks/src/auth/Render.astro",
    ).replaceAll('from "./view.ts"', 'from "../../../src/auth/view.ts"'),
  )
  Form = (await import(/* @vite-ignore */ cachePath("Form.ts"))).default
  Auth = (await import(/* @vite-ignore */ cachePath("Auth.ts"))).default
  container = await experimental_AstroContainer.create()
})

afterAll(() => rmSync(OUT, { recursive: true, force: true }))

beforeEach(() => {
  configureDefinitionForms(async (id) => (id === formBody.id ? formBody : null))
})

describe("core/form render", () => {
  it("renders every field type as the right control with alerts and the form action", async () => {
    const html = await container.renderToString(Form, {
      props: {
        block: formBlock({
          definition: "appointment-request",
          action: "submit",
          submitLabel: "Book now",
          successMessage: "Request received.",
        }),
        returnPath: "/contact/",
      },
    })
    expect(html).toContain('method="post"')
    expect(html).toContain('action="/wa-api/definitions/appointment-request/actions/submit/form"')
    expect(html).toContain('<input type="hidden" name="_return" value="/contact/"')

    expect(html).toMatch(/minlength="2"/)
    expect(html).toMatch(/maxlength="80"/)
    expect(html).toMatch(/<input[^>]*name="full_name"[^>]*type="text"/)
    expect(html).toMatch(/<input[^>]*name="email"[^>]*type="email"/)
    expect(html).toMatch(/<input[^>]*name="website"[^>]*type="url"/)
    expect(html).toMatch(/pattern="https:\/\/\.\*"/)
    expect(html).toMatch(/<input[^>]*name="phone"[^>]*type="tel"/)
    expect(html).toMatch(/<input[^>]*name="seats"[^>]*type="number"/)
    expect(html).toMatch(/min="1"/)
    expect(html).toMatch(/max="10"/)
    expect(html).toMatch(/<textarea[^>]*name="message"/)
    expect(html).toMatch(/<select[^>]*name="topic"/)
    expect(html).toMatch(/<option[^>]*value="General"/)
    expect(html).toMatch(/<option[^>]*value="Booking"/)
    expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*name="consent"/)
    expect(html).not.toContain('name="secret"')
    expect(html).not.toContain('name="internal"')
    expect(html).toContain("Book now")
    expect(html).toContain("Request received.")
    for (const status of ["ok", "invalid", "auth", "limited", "error"]) {
      expect(html).toContain(`id="wa-form-appointment-request-${status}"`)
    }
    expect(html).toContain("target:block")
    expect(html).not.toContain('data-wa-form=""')
  })

  it("renders nothing for an unknown or inactive definition", async () => {
    const html = await container.renderToString(Form, {
      props: {
        block: formBlock({ definition: "missing-form", action: "submit" }),
        returnPath: "/",
      },
    })
    expect(html).not.toContain("<form")
  })
})

describe("core/auth render", () => {
  const authHtml = (mode: string, extra: Record<string, unknown> = {}) =>
    container.renderToString(Auth, {
      props: {
        block: {
          _type: "core/auth",
          _key: "a1",
          _version: 1,
          attrs: { mode, ...extra },
        } as BlockNode,
        returnPath: "/account/",
      },
    })

  it("renders the register form with password rules and auth alerts", async () => {
    const html = await authHtml("register")
    expect(html).toContain('action="/wa-api/site-auth/register"')
    expect(html).toContain('<input type="hidden" name="_return" value="/account/"')
    expect(html).toContain('name="name"')
    expect(html).toContain('name="email"')
    expect(html).toMatch(/<input[^>]*name="password"[^>]*type="password"/)
    expect(html).toMatch(/minlength="8"/)
    expect(html).toContain('autocomplete="new-password"')
    for (const status of [
      "registered",
      "closed",
      "exists",
      "invalid",
      "signed-in",
      "signed-out",
      "limited",
      "error",
    ]) {
      expect(html).toContain(`id="wa-auth-${status}"`)
    }
  })

  it("renders login without a name field and logout as one button", async () => {
    const login = await authHtml("login", { submitLabel: "Enter" })
    expect(login).toContain('action="/wa-api/site-auth/login"')
    expect(login).not.toContain('name="name"')
    expect(login).toContain('autocomplete="current-password"')
    expect(login).toContain("Enter")
    const logout = await authHtml("logout")
    expect(logout).toContain('action="/wa-api/site-auth/logout"')
    expect(logout).not.toContain('name="password"')
    expect(logout).toContain("Sign out")
  })
})
