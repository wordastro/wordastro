// `.astro` source → template document (docs/21 §10.2). Node or browser only: it loads the Astro
// compiler, so the runtime renderer (`render.ts`) must never import this file.
import { parse } from "@astrojs/compiler-rs"
import { type AstNode, CompileContext, type CompileError, catalogName } from "./compile-context.ts"
import { literalValue } from "./compile-expr.ts"
import { compileMarkup } from "./compile-markup.ts"
import { fieldsFromMembers, type TypeTable } from "./compile-props.ts"
import { type FieldDef, TEMPLATE_VERSION, type TemplateDocument } from "./schema.ts"
import { parseTemplateDocument } from "./validate.ts"

export type { CompileError } from "./compile-context.ts"

export type CompileResult =
  | { ok: true; doc: TemplateDocument }
  /** `needsDeploy`: valid Astro outside the template subset; it only works as a deployed component. */
  | { ok: false; needsDeploy: boolean; errors: CompileError[] }

const FRONTMATTER_RULE =
  "Only `interface Props`, type imports, component imports and `const { … } = Astro.props` are allowed in the frontmatter"

type Binding = TemplateDocument["bindings"][number]

function compileImport(node: AstNode, ctx: CompileContext): void {
  const specs = node.specifiers as AstNode[]
  if (node.importKind === "type" || (specs.length && specs.every((s) => s.importKind === "type"))) {
    return
  }
  const specifier = String(node.source.value)
  const only = specs.length === 1 ? specs[0] : undefined
  const name = catalogName(specifier)
  if (only?.type !== "ImportDefaultSpecifier" || !/\.(astro|svelte)$/.test(specifier) || !name) {
    ctx.fail(
      node,
      "Only type imports and default imports of .astro or .svelte components are allowed",
    )
    return
  }
  ctx.imports.set(only.local.name, { name, specifier, svelte: specifier.endsWith(".svelte") })
}

function isAstroProps(init: AstNode | null): boolean {
  return (
    init?.type === "MemberExpression" &&
    !init.computed &&
    init.object.type === "Identifier" &&
    init.object.name === "Astro" &&
    init.property.name === "props"
  )
}

function compileBindings(node: AstNode, ctx: CompileContext, out: Binding[]): void {
  const decl = node.declarations.length === 1 ? node.declarations[0] : undefined
  if (node.kind !== "const" || decl?.id.type !== "ObjectPattern" || !isAstroProps(decl.init)) {
    ctx.fail(node, FRONTMATTER_RULE)
    return
  }
  for (const p of decl.id.properties as AstNode[]) {
    if (p.type !== "Property" || p.computed || p.key.type !== "Identifier") {
      ctx.fail(p, "Destructure props by name only (no rest or computed keys)")
      continue
    }
    const value = p.value.type === "AssignmentPattern" ? p.value.left : p.value
    if (value.type !== "Identifier") {
      ctx.fail(p, "Nested destructuring of props is not allowed")
      continue
    }
    const binding: Binding = { prop: p.key.name, local: value.name }
    if (p.value.type === "AssignmentPattern") {
      const literal = literalValue(p.value.right)
      if (!literal) ctx.fail(p.value.right, "A prop default must be a literal value")
      else if (literal.value !== undefined) binding.default = literal.value
    }
    out.push(binding)
  }
}

function compileFrontmatter(program: AstNode | undefined, ctx: CompileContext) {
  const bindings: Binding[] = []
  const types: TypeTable = new Map()
  let props: AstNode[] | undefined
  for (const statement of (program?.body ?? []) as AstNode[]) {
    const node =
      statement.type === "ExportNamedDeclaration" && statement.declaration
        ? statement.declaration
        : statement
    if (node.type === "ImportDeclaration") compileImport(node, ctx)
    else if (node.type === "TSInterfaceDeclaration") {
      types.set(node.id.name, node.body.body)
      if (node.id.name === "Props") props = node.body.body
    } else if (
      node.type === "TSTypeAliasDeclaration" &&
      node.typeAnnotation.type === "TSTypeLiteral"
    ) {
      types.set(node.id.name, node.typeAnnotation.members)
      if (node.id.name === "Props") props = node.typeAnnotation.members
    } else if (node.type === "VariableDeclaration") compileBindings(node, ctx, bindings)
    else ctx.fail(node, FRONTMATTER_RULE)
  }
  const fields = props ? fieldsFromMembers(props, types, ctx) : []
  for (const field of fields) {
    const binding = bindings.find((b) => b.prop === field.name)
    if (binding && "default" in binding && !("default" in field)) field.default = binding.default
  }
  return { bindings, fields }
}

/**
 * Field definitions from a full `.astro` component's `interface Props` (docs/21 §3, used by the
 * `@wa/components` Vite plugin for deploy-time components). Unlike `compileTemplate`, other
 * frontmatter code is allowed and ignored.
 */
export function extractProps(source: string): FieldDef[] {
  const parsed = parse(source)
  const ast = parsed.ast as AstNode
  const program = ast.frontmatter?.program
  if (!program) return []
  const ctx = new CompileContext(source)
  const types: TypeTable = new Map()
  let props: AstNode[] | undefined
  const bindings: Binding[] = []
  for (const statement of (program.body ?? []) as AstNode[]) {
    const node =
      statement.type === "ExportNamedDeclaration" && statement.declaration
        ? statement.declaration
        : statement
    if (node.type === "TSInterfaceDeclaration") {
      types.set(node.id.name, node.body.body)
      if (node.id.name === "Props") props = node.body.body
    } else if (
      node.type === "TSTypeAliasDeclaration" &&
      node.typeAnnotation.type === "TSTypeLiteral"
    ) {
      types.set(node.id.name, node.typeAnnotation.members)
      if (node.id.name === "Props") props = node.typeAnnotation.members
    } else if (
      node.type === "VariableDeclaration" &&
      node.kind === "const" &&
      node.declarations.length === 1 &&
      node.declarations[0]?.id.type === "ObjectPattern" &&
      isAstroProps(node.declarations[0]?.init)
    ) {
      compileBindings(node, ctx, bindings)
    }
  }
  const fields = props ? fieldsFromMembers(props, types, ctx) : []
  for (const field of fields) {
    const binding = bindings.find((item) => item.prop === field.name)
    if (binding && "default" in binding && !("default" in field)) field.default = binding.default
  }
  return fields
}

/** Compiles one `.astro` file; every error is collected with its line and column. */
export function compileTemplate(source: string): CompileResult {
  const parsed = parse(source)
  const syntax = parsed.diagnostics.filter((d) => d.severity === "error")
  if (syntax.length) {
    const errors = syntax.map((d) => ({
      line: d.labels[0]?.line ?? 1,
      column: (d.labels[0]?.column ?? 0) + 1,
      message: d.text,
    }))
    return { ok: false, needsDeploy: false, errors }
  }
  const ctx = new CompileContext(source)
  const ast = parsed.ast as AstNode
  const { bindings, fields } = compileFrontmatter(ast.frontmatter?.program, ctx)
  const locals = new Set(bindings.map((b) => b.local))
  const body = compileMarkup(ast.body ?? [], ctx, locals)
  if (ctx.errors.length) return { ok: false, needsDeploy: true, errors: ctx.errors }
  const checked = parseTemplateDocument({
    version: TEMPLATE_VERSION,
    props: fields,
    bindings,
    slots: [...ctx.slots],
    assets: ctx.assets,
    body,
  })
  if (checked.ok) return { ok: true, doc: checked.doc }
  const errors = checked.issues.map((i) => ({
    line: 1,
    column: 1,
    message: `${i.path ? `${i.path}: ` : ""}${i.message}`,
  }))
  return { ok: false, needsDeploy: true, errors }
}
