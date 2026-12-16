// Definition body schema: versioned JSON data, no executable code (docs/10 provider.md §3.1).
import { z } from "zod"
import { CORE_CONTRACTS } from "../contracts/index.ts"
import { flowDefinitionSchema, parseFlowCall } from "../providers/flow-definition.ts"

export const MAX_DEFINITION_BYTES = 256 * 1024
const SLUG = /^[a-z][a-z0-9-]*$/
const COLLECTION_NAME = /^[a-z][a-z0-9_-]*$/
const FIELD_NAME = /^[a-z_][a-z0-9_-]*$/
const ACTION_NAME = /^[a-z][a-z0-9_-]*$/

export const FIELD_TYPES = [
  "text",
  "email",
  "url",
  "tel",
  "number",
  "textarea",
  "select",
  "checkbox",
  "hidden",
] as const

const fieldSchema = z
  .object({
    name: z.string().min(1).max(64).regex(FIELD_NAME, "Invalid field name"),
    type: z.enum(FIELD_TYPES),
    required: z.boolean().optional(),
    minLength: z.number().int().min(0).max(1_000_000).optional(),
    maxLength: z.number().int().min(0).max(1_000_000).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    pattern: z.string().max(200, "Pattern is too long").optional(),
    options: z.array(z.string().max(200)).max(200).optional(),
    hidden: z.boolean().optional(),
  })
  .strict()
  .superRefine((field, ctx) => {
    if (field.pattern !== undefined) {
      try {
        new RegExp(field.pattern)
      } catch {
        ctx.addIssue({
          code: "custom",
          path: ["pattern"],
          message: "Invalid regular expression pattern",
        })
      }
    }
    if (
      field.minLength !== undefined &&
      field.maxLength !== undefined &&
      field.minLength > field.maxLength
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["minLength"],
        message: "minLength is greater than maxLength",
      })
    }
  })

const collectionSchema = z
  .object({ fields: z.array(fieldSchema).max(200), hidden: z.boolean().optional() })
  .strict()

const pathSchema = z
  .string()
  .max(200)
  .regex(/^\$\.[A-Za-z0-9_.-]+$/, "Invalid path")

function isCoreOperation(call: string): boolean {
  const parsed = parseFlowCall(call)
  if (!parsed) return false
  const separator = parsed.ref.lastIndexOf("@")
  const id = parsed.ref.slice(0, separator)
  const version = Number(parsed.ref.slice(separator + 1))
  const contract = CORE_CONTRACTS.find((item) => item.id === id && item.version === version)
  return Boolean(contract && Object.hasOwn(contract.operations, parsed.op))
}

const stepSchema = z.union([
  z.object({ validate: z.string().max(64).regex(COLLECTION_NAME) }).strict(),
  z
    .object({
      insert: z.string().max(64).regex(COLLECTION_NAME),
      data: pathSchema,
    })
    .strict(),
  z
    .object({
      query: z.string().max(64).regex(COLLECTION_NAME),
      limit: z.number().int().min(1).max(50).optional(),
    })
    .strict(),
  z
    .object({
      call: z.literal("email.send"),
      input: z.record(z.string(), z.unknown()),
    })
    .strict()
    .superRefine((step, ctx) => {
      for (const key of ["to", "cc", "bcc"]) {
        if (!(key in step.input)) continue
        const value = step.input[key]
        const values = typeof value === "string" ? [value] : Array.isArray(value) ? value : null
        const literal =
          values !== null &&
          values.every(
            (item) => typeof item === "string" && !item.includes("{{") && !item.startsWith("$."),
          )
        if (!literal) {
          ctx.addIssue({
            code: "custom",
            path: ["input", key],
            message: `Recipient field "${key}" must be a literal string or array of literal strings`,
          })
        }
      }
    }),
  z.object({ emit: z.string().min(1).max(100) }).strict(),
  z.object({ respond: z.record(z.string(), z.unknown()) }).strict(),
])

export const definitionBodySchema = z
  .object({
    id: z.string().min(1).max(64).regex(SLUG, "Use a lowercase slug"),
    name: z.string().trim().min(1).max(120),
    version: z.number().int().min(1),
    collections: z.record(z.string().max(64).regex(COLLECTION_NAME), collectionSchema),
    actions: z.record(
      z.string().max(64).regex(ACTION_NAME),
      z
        .object({
          public: z.boolean().optional(),
          access: z.enum(["public", "member"]).optional(),
          steps: z.array(stepSchema).min(1),
        })
        .strict(),
    ),
    flows: z.array(flowDefinitionSchema).max(5).optional(),
  })
  .strict()
  .superRefine((body, ctx) => {
    body.flows?.forEach((flow, flowIndex) => {
      flow.steps.forEach((step, stepIndex) => {
        for (const key of ["call", "compensate"] as const) {
          const call = step[key]
          if (!call || isCoreOperation(call)) continue
          ctx.addIssue({
            code: "custom",
            path: ["flows", flowIndex, "steps", stepIndex, key],
            message: `Unknown core provider operation: ${call}`,
          })
        }
      })
    })
    const bytes = new TextEncoder().encode(JSON.stringify(body)).length
    if (bytes > MAX_DEFINITION_BYTES) {
      ctx.addIssue({
        code: "custom",
        path: [],
        message: `Definition body exceeds ${MAX_DEFINITION_BYTES} bytes`,
      })
    }
  })

export type DefinitionField = z.infer<typeof fieldSchema>
export type DefinitionStep = z.infer<typeof stepSchema>
export type DefinitionAction = z.infer<typeof definitionBodySchema>["actions"][string]

/** Effective action access: explicit `access` wins, then legacy `public: true`, else admin only. */
export function actionAccess(action: DefinitionAction): "public" | "member" | "admin" {
  if (action.access) return action.access
  return action.public === true ? "public" : "admin"
}
export type DefinitionBody = z.infer<typeof definitionBodySchema>
