// Template document (docs/21 §10.2): a restricted `.astro` file as data. The server re-validates
// every pushed document with `parseTemplateDocument` (validate.ts); this schema is the trust boundary.
import { z } from "zod"

export const TEMPLATE_VERSION = 1
export const MAX_TEMPLATE_BYTES = 256 * 1024
export const MAX_TEMPLATE_DEPTH = 64

export type Literal = string | number | boolean | null

export type Expr =
  | { t: "lit"; v?: Literal }
  | { t: "var"; name: string }
  | { t: "get"; obj: Expr; key: Expr }
  | { t: "cond"; test: Expr; yes: Expr; no: Expr }
  | { t: "logic"; op: "&&" | "||" | "??"; left: Expr; right: Expr }
  | { t: "not"; arg: Expr }
  | { t: "bin"; op: BinaryOp; left: Expr; right: Expr }
  | { t: "tpl"; quasis: string[]; exprs: Expr[] }
  | { t: "arr"; items: Expr[] }
  | { t: "obj"; props: [string, Expr][] }
  | { t: "map"; list: Expr; params: string[]; body: Expr }
  | { t: "jsx"; nodes: TemplateNode[] }

export const BINARY_OPS = ["===", "!==", "==", "!=", "<", "<=", ">", ">=", "+"] as const
export type BinaryOp = (typeof BINARY_OPS)[number]

/** `v: null` is a boolean attribute (`<input disabled>`). */
export interface Attr {
  n: string
  v: Expr | null
}

export type TemplateNode =
  | { t: "text"; v: string }
  | { t: "expr"; e: Expr }
  | { t: "el"; tag: string; attrs: Attr[]; children: TemplateNode[] }
  | { t: "comp"; name: string; attrs: Attr[]; children: TemplateNode[] }
  | { t: "frag"; slot?: string; children: TemplateNode[] }
  | { t: "slot"; name: string; fallback: TemplateNode[] }
  | { t: "island"; name: string; client: "load" | "idle" | "visible"; attrs: Attr[] }
  | { t: "script"; asset: number }

export const FIELD_TYPES = [
  "string",
  "markdown",
  "number",
  "boolean",
  "select",
  "image",
  "reference",
  "link",
  "datetime",
  "repeater",
  "object",
  "json",
] as const

/** A prop as a field definition (docs/21 §3). */
export interface FieldDef {
  name: string
  type: (typeof FIELD_TYPES)[number]
  required: boolean
  default?: unknown
  options?: string[]
  targetCollection?: string
  fields?: FieldDef[]
  label?: string
  description?: string
  hidden?: boolean
  overridable?: boolean
}

export type Asset =
  | { kind: "script"; src?: string; code?: string }
  | { kind: "island"; name: string; specifier: string }

export interface TemplateDocument {
  version: typeof TEMPLATE_VERSION
  props: FieldDef[]
  /** `const { prop: local = default } = Astro.props`. */
  bindings: { prop: string; local: string; default?: unknown }[]
  slots: string[]
  assets: Asset[]
  body: TemplateNode[]
}

const name = z
  .string()
  .max(64)
  .regex(/^[A-Za-z_$][\w$]*$/)
const catalogName = z
  .string()
  .max(100)
  .regex(/^(core|theme|site)\/[A-Za-z][\w-]*$/)
const attrName = z
  .string()
  .max(64)
  .regex(/^[A-Za-z_@][\w:.@-]*$/)
const tag = z
  .string()
  .max(64)
  .regex(/^[a-z][a-z0-9-]*$/)
  .refine((t) => t !== "script" && t !== "style", "script and style are not elements here")
const literal = z.union([z.string().max(10_000), z.number(), z.boolean(), z.null()])
const text = z.string().max(50_000)

const expr: z.ZodType<Expr> = z.lazy(() =>
  z.discriminatedUnion("t", [
    z.object({ t: z.literal("lit"), v: literal.optional() }),
    z.object({ t: z.literal("var"), name }),
    z.object({ t: z.literal("get"), obj: expr, key: expr }),
    z.object({ t: z.literal("cond"), test: expr, yes: expr, no: expr }),
    z.object({ t: z.literal("logic"), op: z.enum(["&&", "||", "??"]), left: expr, right: expr }),
    z.object({ t: z.literal("not"), arg: expr }),
    z.object({ t: z.literal("bin"), op: z.enum(BINARY_OPS), left: expr, right: expr }),
    z.object({
      t: z.literal("tpl"),
      quasis: z.array(text).max(200),
      exprs: z.array(expr).max(200),
    }),
    z.object({ t: z.literal("arr"), items: z.array(expr).max(1000) }),
    z.object({
      t: z.literal("obj"),
      props: z.array(z.tuple([z.string().max(200), expr])).max(200),
    }),
    z.object({ t: z.literal("map"), list: expr, params: z.array(name).max(2), body: expr }),
    z.object({ t: z.literal("jsx"), nodes: z.array(node).max(1000) }),
  ]),
)

const attr: z.ZodType<Attr> = z.lazy(() => z.object({ n: attrName, v: expr.nullable() }))
const attrs = z.array(attr).max(100)

const node: z.ZodType<TemplateNode> = z.lazy(() =>
  z.discriminatedUnion("t", [
    z.object({ t: z.literal("text"), v: text }),
    z.object({ t: z.literal("expr"), e: expr }),
    z.object({ t: z.literal("el"), tag, attrs, children: z.array(node).max(1000) }),
    z.object({ t: z.literal("comp"), name: catalogName, attrs, children: z.array(node).max(1000) }),
    z.object({ t: z.literal("frag"), slot: name.optional(), children: z.array(node).max(1000) }),
    z.object({ t: z.literal("slot"), name, fallback: z.array(node).max(1000) }),
    z.object({
      t: z.literal("island"),
      name: catalogName,
      client: z.enum(["load", "idle", "visible"]),
      attrs,
    }),
    z.object({ t: z.literal("script"), asset: z.number().int().min(0).max(99) }),
  ]),
)

const fieldDef: z.ZodType<FieldDef> = z.lazy(() =>
  z.object({
    name: z.string().max(64),
    type: z.enum(FIELD_TYPES),
    required: z.boolean(),
    default: z.unknown().optional(),
    options: z.array(z.string().max(200)).max(100).optional(),
    targetCollection: z.string().max(64).optional(),
    fields: z.array(fieldDef).max(100).optional(),
    label: z.string().max(200).optional(),
    description: z.string().max(1000).optional(),
    hidden: z.boolean().optional(),
    overridable: z.boolean().optional(),
  }),
)

const asset = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("script"),
    src: z.string().max(2048).optional(),
    code: text.optional(),
  }),
  z.object({ kind: z.literal("island"), name: catalogName, specifier: z.string().max(500) }),
])

export const templateDocumentSchema: z.ZodType<TemplateDocument> = z.object({
  version: z.literal(TEMPLATE_VERSION),
  props: z.array(fieldDef).max(100),
  bindings: z
    .array(z.object({ prop: name, local: name, default: z.unknown().optional() }))
    .max(100),
  slots: z.array(name).max(50),
  assets: z.array(asset).max(100),
  body: z.array(node).max(1000),
})

/** Stable asset path for a built island bundle (`site/Counter` → `islands/site-Counter.js`). */
export const islandAssetPath = (name: string) => `islands/${name.replaceAll("/", "-")}.js`
/** Stable asset path for an inline `<script>` in a template document. */
export const scriptAssetPath = (index: number) => `scripts/script-${index}.js`
