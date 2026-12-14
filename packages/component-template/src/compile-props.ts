// `interface Props` → field definitions (docs/21 §3), JSDoc tags included.
import type { AstNode, CompileContext } from "./compile-context.ts"
import type { FieldDef } from "./schema.ts"

/** Local `interface X` / `type X = {…}` bodies, so `items: Item[]` resolves to sub-fields. */
export type TypeTable = Map<string, AstNode[]>

const IMAGE_TYPES = new Set(["ImageMetadata", "WaImage"])

function typeArgs(ref: AstNode): AstNode[] {
  return (ref.typeArguments ?? ref.typeParameters)?.params ?? []
}

function fieldType(
  type: AstNode,
  types: TypeTable,
  ctx: CompileContext,
  depth: number,
): Omit<FieldDef, "name" | "required"> {
  switch (type.type) {
    case "TSStringKeyword":
      return { type: "string" }
    case "TSNumberKeyword":
      return { type: "number" }
    case "TSBooleanKeyword":
      return { type: "boolean" }
    case "TSUnionType": {
      const members = (type.types as AstNode[]).filter(
        (t) => t.type !== "TSUndefinedKeyword" && t.type !== "TSNullKeyword",
      )
      if (members.length === 1 && members[0]) return fieldType(members[0], types, ctx, depth)
      const options = members.map((t) => t.type === "TSLiteralType" && t.literal.value)
      if (options.every((o) => typeof o === "string")) return { type: "select", options }
      return { type: "json" }
    }
    case "TSArrayType":
      return repeater(type.elementType, types, ctx, depth)
    case "TSTypeLiteral":
      return { type: "object", fields: fieldsFromMembers(type.members, types, ctx, depth + 1) }
    case "TSTypeReference": {
      const name: string = type.typeName.type === "Identifier" ? type.typeName.name : ""
      const [arg] = typeArgs(type)
      if (IMAGE_TYPES.has(name)) return { type: "image" }
      if (name === "WaLink") return { type: "link" }
      if (name === "Date") return { type: "datetime" }
      if (name === "Reference" && arg?.type === "TSLiteralType") {
        return { type: "reference", targetCollection: String(arg.literal.value) }
      }
      if ((name === "Array" || name === "ReadonlyArray") && arg) {
        return repeater(arg, types, ctx, depth)
      }
      const local = types.get(name)
      if (local && depth < 8) {
        return { type: "object", fields: fieldsFromMembers(local, types, ctx, depth + 1) }
      }
      return { type: "json" }
    }
  }
  return { type: "json" }
}

function repeater(item: AstNode, types: TypeTable, ctx: CompileContext, depth: number) {
  const inner = fieldType(item, types, ctx, depth + 1)
  const fields =
    inner.type === "object" ? inner.fields : [{ name: "item", required: true, ...inner }]
  return { type: "repeater" as const, fields }
}

/** JSDoc right before a member: `@label`, `@description`, `@default`, `@hidden`, `@overridable`. */
function jsDoc(text: string): Partial<FieldDef> & { markdown?: boolean } {
  const doc = /\/\*\*([\s\S]*?)\*\/\s*$/.exec(text)?.[1]
  if (!doc) return {}
  const lines = doc.split("\n").map((l) => l.replace(/^\s*\*?\s?/, "").trim())
  const out: Partial<FieldDef> & { markdown?: boolean } = {}
  const prose: string[] = []
  for (const line of lines) {
    const tag = /^@(\w+)\s*(.*)$/.exec(line)
    if (!tag) {
      if (line) prose.push(line)
      continue
    }
    const [, name, value = ""] = tag
    if (name === "label") out.label = value
    else if (name === "description") out.description = value
    else if (name === "hidden") out.hidden = true
    else if (name === "overridable") out.overridable = true
    else if (name === "format" && value === "markdown") out.markdown = true
    else if (name === "default") {
      try {
        out.default = JSON.parse(value)
      } catch {
        out.default = value
      }
    }
  }
  if (!out.description && prose.length) out.description = prose.join(" ")
  return out
}

export function fieldsFromMembers(
  members: AstNode[],
  types: TypeTable,
  ctx: CompileContext,
  depth = 0,
): FieldDef[] {
  const fields: FieldDef[] = []
  let previousEnd = members[0] ? ctx.source.lastIndexOf("{", members[0].start) + 1 : 0
  for (const member of members) {
    const comment = ctx.source.slice(previousEnd, member.start)
    previousEnd = member.end
    if (
      member.type !== "TSPropertySignature" ||
      member.computed ||
      member.key.type !== "Identifier"
    ) {
      ctx.fail(member, "Props may only declare plain named properties")
      continue
    }
    const annotation = member.typeAnnotation?.typeAnnotation
    const kind = annotation ? fieldType(annotation, types, ctx, depth) : { type: "json" as const }
    const { markdown, ...doc } = jsDoc(comment)
    const type = markdown && kind.type === "string" ? "markdown" : kind.type
    fields.push({ name: member.key.name, required: !member.optional, ...kind, type, ...doc })
  }
  return fields
}
