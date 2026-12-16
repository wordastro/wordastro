// Input validation for definition collections: Zod schema derived from field data.
import { z } from "zod"
import { ServiceError } from "../services/context.ts"
import type { DefinitionBody, DefinitionField } from "./schema.ts"

function fieldZod(field: DefinitionField): z.ZodType {
  if (field.type === "number") {
    let numberSchema = z.number()
    if (field.min !== undefined) numberSchema = numberSchema.min(field.min)
    if (field.max !== undefined) numberSchema = numberSchema.max(field.max)
    return field.required ? numberSchema : numberSchema.optional()
  }
  if (field.type === "checkbox") {
    const bool = z.boolean()
    return field.required ? bool : bool.optional()
  }
  let stringSchema = z.string()
  if (field.type === "email") {
    stringSchema = stringSchema.refine(
      (value) => z.email().safeParse(value).success,
      "Invalid email address",
    )
  } else if (field.type === "url") {
    stringSchema = stringSchema.refine((value) => z.url().safeParse(value).success, "Invalid URL")
  }
  if (field.minLength !== undefined) stringSchema = stringSchema.min(field.minLength)
  if (field.maxLength !== undefined) stringSchema = stringSchema.max(field.maxLength)
  if (field.pattern !== undefined) {
    try {
      stringSchema = stringSchema.regex(new RegExp(field.pattern))
    } catch {
      throw new ServiceError(422, "VALIDATION_ERROR", "Invalid field pattern", {
        [field.name]: "Invalid regular expression pattern",
      })
    }
  }
  if (field.options && field.options.length > 0) {
    const allowed = field.options
    stringSchema = stringSchema.refine((value) => allowed.includes(value), "Invalid option")
  }
  return field.required ? stringSchema : stringSchema.optional()
}

function collectionSchema(fields: DefinitionField[]): z.ZodObject<Record<string, z.ZodType>> {
  const visible = fields.filter((field) => field.hidden !== true)
  return z.object(Object.fromEntries(visible.map((field) => [field.name, fieldZod(field)])))
}

export function parseCollectionInput(
  body: DefinitionBody,
  collectionName: string,
  input: unknown,
): Record<string, unknown> {
  const collection = body.collections[collectionName]
  if (!collection) {
    throw new ServiceError(422, "VALIDATION_ERROR", `Unknown collection: ${collectionName}`, {
      validate: `Unknown collection: ${collectionName}`,
    })
  }
  const fields = collection.hidden ? [] : collection.fields
  const parsed = collectionSchema(fields).safeParse(input ?? {})
  if (!parsed.success) {
    const fields: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      fields[issue.path.map(String).join(".") || "_"] = issue.message
    }
    throw new ServiceError(422, "VALIDATION_ERROR", "Invalid input", fields)
  }
  return parsed.data
}
