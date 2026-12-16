import type { DefinitionFormField } from "./definition.ts"

export const FORM_STATUSES = [
  { status: "ok", variant: "success", text: "Thank you! Your submission has been received." },
  {
    status: "invalid",
    variant: "destructive",
    text: "Please check the form and try again.",
  },
  { status: "auth", variant: "destructive", text: "Authentication is required." },
  { status: "limited", variant: "warning", text: "Too many requests. Please try again later." },
  { status: "error", variant: "destructive", text: "Something went wrong. Please try again." },
] as const

export type FormStatus = (typeof FORM_STATUSES)[number]["status"]

export interface FormFieldView {
  field: DefinitionFormField
  id: string
  label: string
  control: "input" | "textarea" | "select" | "checkbox"
  inputType?: string
}

const INPUT_TYPES = new Set(["text", "email", "url", "tel", "number"])

export const labelOf = (name: string) =>
  name.replace(/[_-]+/g, " ").replace(/^\w/, (letter) => letter.toUpperCase())

/** Visible controls for a definition form: hidden fields are skipped, unknown types dropped. */
export function formFields(
  definition: string,
  fields: readonly DefinitionFormField[],
): FormFieldView[] {
  return fields.flatMap<FormFieldView>((field): FormFieldView[] => {
    if (field.type === "hidden" || field.hidden) return []
    const base = { field, id: `wa-form-${definition}-${field.name}`, label: labelOf(field.name) }
    if (INPUT_TYPES.has(field.type)) {
      return [{ ...base, control: "input" as const, inputType: field.type }]
    }
    if (field.type === "textarea") return [{ ...base, control: "textarea" as const }]
    if (field.type === "select") return [{ ...base, control: "select" as const }]
    if (field.type === "checkbox") return [{ ...base, control: "checkbox" as const }]
    return []
  })
}

export const fieldAttrs = (field: DefinitionFormField) => ({
  required: field.required || undefined,
  minlength: field.minLength,
  maxlength: field.maxLength,
  min: field.min,
  max: field.max,
  pattern: field.pattern,
})
