// Registry definitions for template/compiled components (docs/21 §3–4): a catalog name such as
// `site/Price` accepts free-form attrs (field validation belongs to the component catalog) and can
// hold default/named slots.
import { z } from "zod"
import { type BlockDefinition, type BlockRegistry, defineBlock } from "./define.ts"

export interface ComponentFieldInfo {
  name: string
  type: string
  options?: (string | { value: string; label?: string })[]
}

export interface ComponentBlockInfo {
  name: string
  title: string
  description?: string
  /** Prop field definitions from the catalog; known props are type-checked when present. */
  fields?: ComponentFieldInfo[]
}

function propSchema(field: ComponentFieldInfo): z.ZodType {
  switch (field.type) {
    case "number":
    case "integer":
    case "range":
      return z.number().finite()
    case "boolean":
    case "trueFalse":
      return z.boolean()
    case "select":
    case "radio":
    case "buttonGroup": {
      const values = (field.options ?? [])
        .map((option) => (typeof option === "string" ? option : option.value))
        .filter((value): value is string => typeof value === "string" && value.length > 0)
      if (values.length > 0) {
        return z.string().refine((value) => values.includes(value), "is not an allowed option")
      }
      return z.string()
    }
    case "string":
    case "text":
    case "textarea":
    case "markdown":
    case "email":
    case "url":
    case "password":
    case "date":
    case "datePicker":
    case "datetime":
    case "dateTimePicker":
    case "time":
    case "timePicker":
    case "colorPicker":
    case "image":
    case "file":
    case "reference":
    case "link":
    case "postObject":
    case "pageLink":
    case "user":
    case "taxonomy":
    case "oembed":
    case "iconPicker":
      return z.string()
    default:
      return z.unknown()
  }
}

export function defineComponentBlock(info: ComponentBlockInfo): BlockDefinition {
  return defineBlock({
    name: info.name,
    title: info.title,
    description: info.description,
    category: "theme",
    icon: "component",
    version: 1,
    attrs:
      info.fields && info.fields.length > 0
        ? z
            .object(
              Object.fromEntries(
                info.fields.map((field) => [field.name, propSchema(field).nullable().optional()]),
              ),
            )
            .passthrough()
        : z.record(z.string(), z.unknown()),
    supports: {
      color: true,
      typography: true,
      spacing: true,
      dimensions: true,
      border: true,
      shadow: true,
      layout: true,
      anchor: true,
      className: true,
    },
    allowedBlocks: "all",
  })
}

export function registerComponentBlocks(
  registry: BlockRegistry,
  components: readonly ComponentBlockInfo[],
): void {
  for (const component of components) {
    if (registry.get(component.name)) continue
    registry.register(defineComponentBlock(component))
  }
}
