import { describe, expect, it } from "vitest"
import { compileTemplate } from "./compile.ts"

const PROPS = "---\nconst { a, list = [] } = Astro.props\n---\n"

/** Compiles and returns the first error message, asserting a needs-deploy rejection. */
function rejection(source: string) {
  const result = compileTemplate(source)
  if (result.ok) throw new Error("expected a rejection")
  expect(result.needsDeploy).toBe(true)
  return result.errors
}

describe("compileTemplate rejections", () => {
  it.each([
    ["a frontmatter statement", "---\nconst x = 1 + 2\n---\n<p />", "frontmatter"],
    ["a value import", '---\nimport { x } from "./x"\n---\n<p />', "Only type imports"],
    ["a function in the frontmatter", "---\nfunction f() {}\n---\n<p />", "frontmatter"],
    ["a let binding", "---\nlet { a } = Astro.props\n---\n<p />", "frontmatter"],
    ["a rest prop", "---\nconst { ...rest } = Astro.props\n---\n<p />", "rest"],
    ["a non-literal default", "---\nconst { a = Date.now() } = Astro.props\n---\n<p />", "literal"],
    ["a function call", `${PROPS}<p>{a.toUpperCase()}</p>`, "Function calls"],
    ["new", `${PROPS}<p>{new Date()}</p>`, "NewExpression"],
    ["an assignment", `${PROPS}<p>{a = 1}</p>`, "AssignmentExpression"],
    ["an unknown name", `${PROPS}<p>{window}</p>`, "Unknown name `window`"],
    ["Astro.props in markup", `${PROPS}<p>{Astro.props.a}</p>`, "Unknown name `Astro`"],
    ["arithmetic other than +", `${PROPS}<p>{a * 2}</p>`, "BinaryExpression"],
    [
      "a map with a block body",
      `${PROPS}<ul>{list.map((x) => { const y = x; return y })}</ul>`,
      "only return",
    ],
    ["a spread attribute", `${PROPS}<p {...a} />`, "Spread"],
    ["<style>", `${PROPS}<p /><style>p { color: red }</style>`, "<style>"],
    ["set:html", `${PROPS}<p set:html={a} />`, "set:html"],
    ["an event handler", `${PROPS}<button onclick="go()">x</button>`, "Event handler"],
    ["a directive", `${PROPS}<p is:raw>x</p>`, "Directive"],
    ["an unknown component", `${PROPS}<Card />`, "Unknown component"],
    [
      "a Svelte component without client:*",
      '---\nimport C from "./C.svelte"\n---\n<C />',
      "needs client",
    ],
    [
      "client:* on an Astro component",
      '---\nimport C from "./C.astro"\n---\n<C client:load />',
      "Only Svelte",
    ],
    [
      "client:only",
      '---\nimport C from "./C.svelte"\n---\n<C client:only="svelte" />',
      "needs client",
    ],
    ["a dynamic slot name", `${PROPS}<slot name={a} />`, "plain string"],
  ])("rejects %s", (_, source, message) => {
    expect(rejection(source)[0]?.message).toContain(message)
  })

  it("collects every error with its line and column", () => {
    const errors = rejection(`${PROPS}<div>\n  <p>{a()}</p>\n  <p set:html={a} />\n</div>`)
    expect(errors.map((e) => [e.line, e.column])).toEqual([
      [5, 7],
      [6, 6],
    ])
  })

  it("reports syntax errors without needsDeploy", () => {
    const result = compileTemplate("<div>{a.</div>")
    expect(result).toMatchObject({ ok: false, needsDeploy: false })
  })
})
