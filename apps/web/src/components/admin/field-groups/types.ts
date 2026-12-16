// Client state and serializers for the field group editor. The form posts two hidden JSON
// fields: `fields` (with conditional groups and wrappers) and `location` (OR groups of rules).

export interface ConditionRuleState {
  field: string
  operator: string
  value: string
}

export interface FieldRowState {
  uid: number
  label: string
  name: string
  type: string
  required: boolean
  options: string
  defaultValue: string
  instructions: string
  width: string
  wrapperClass: string
  wrapperId: string
  /** The first AND rule of the first group, shown inline on the row. */
  firstRule: ConditionRuleState
  /** Additional AND rules of the first group. */
  extraRules: ConditionRuleState[]
  /** Additional OR groups, each with one or more AND rules. */
  groups: ConditionRuleState[][]
}

export interface LocationRuleState {
  param: string
  operator: string
  value: string
}

export interface FieldGroupValuesInput {
  title: string
  active: boolean
  menuOrder: number
  postType: string
  location: { param: string; operator: string; value: string }[][]
  fields: {
    label?: string
    name: string
    type: string
    required?: boolean
    options?: unknown[]
    defaultValue?: unknown
    instructions?: string
    conditionalLogic?: unknown
    wrapper?: unknown
  }[]
}

export const OPERATORS = [
  "==",
  "!=",
  "==empty",
  "!=empty",
  "==contains",
  "!=contains",
  "==pattern",
  ">",
  "<",
]

function wrapperOf(field: { wrapper?: unknown }): { width: string; class: string; id: string } {
  const value =
    field.wrapper && typeof field.wrapper === "object"
      ? (field.wrapper as Record<string, unknown>)
      : {}
  return {
    width: typeof value.width === "number" ? String(value.width) : "",
    class: typeof value.class === "string" ? value.class : "",
    id: typeof value.id === "string" ? value.id : "",
  }
}

function conditionGroups(conditional: unknown): ConditionRuleState[][] {
  if (!Array.isArray(conditional) || conditional.length === 0) return []
  const groups = Array.isArray(conditional[0])
    ? (conditional as unknown[][])
    : [conditional as unknown[]]
  return groups
    .map((group) =>
      (Array.isArray(group) ? group : []).flatMap((raw) => {
        if (!raw || typeof raw !== "object") return []
        const rule = raw as Record<string, unknown>
        const field = String(rule.field ?? "")
        if (!field) return []
        return [
          {
            field,
            operator: String(rule.operator ?? "=="),
            value: rule.value === undefined || rule.value === null ? "" : String(rule.value),
          },
        ]
      }),
    )
    .filter((group) => group.length > 0)
}

export function fieldRowFromInput(
  field: FieldGroupValuesInput["fields"][number],
  uid: number,
  defaultType: string,
): FieldRowState {
  const groupsOfField = conditionGroups(field.conditionalLogic)
  const wrapper = wrapperOf(field)
  return {
    uid,
    label: field.label ?? "",
    name: field.name,
    type: field.type || defaultType,
    required: field.required ?? false,
    options: (field.options ?? [])
      .map((option) =>
        typeof option === "string"
          ? option
          : String((option as { value?: unknown } | null)?.value ?? ""),
      )
      .join(", "),
    defaultValue:
      field.defaultValue === undefined || field.defaultValue === null
        ? ""
        : typeof field.defaultValue === "string"
          ? field.defaultValue
          : typeof field.defaultValue === "boolean"
            ? String(field.defaultValue)
            : JSON.stringify(field.defaultValue),
    instructions: field.instructions ?? "",
    width: wrapper.width,
    wrapperClass: wrapper.class,
    wrapperId: wrapper.id,
    firstRule: groupsOfField[0]?.[0]
      ? { ...groupsOfField[0][0] }
      : { field: "", operator: "==", value: "" },
    extraRules: (groupsOfField[0]?.slice(1) ?? []).map((rule) => ({ ...rule })),
    groups: groupsOfField.slice(1).map((group) => group.map((rule) => ({ ...rule }))),
  }
}

export function emptyFieldRow(uid: number, defaultType: string): FieldRowState {
  return {
    uid,
    label: "",
    name: "",
    type: defaultType,
    required: false,
    options: "",
    defaultValue: "",
    instructions: "",
    width: "",
    wrapperClass: "",
    wrapperId: "",
    firstRule: { field: "", operator: "==", value: "" },
    extraRules: [],
    groups: [],
  }
}

function readCondition(rule: ConditionRuleState) {
  return {
    field: rule.field.trim(),
    operator: rule.operator || "==",
    value: rule.value,
  }
}

export function serializeFields(fields: FieldRowState[]): Record<string, unknown>[] {
  const values = fields
    .map((field) => {
      const label = field.label.trim()
      const name = field.name.trim()
      const type = field.type || "text"
      const options = field.options.trim()
      const defaultValue = field.defaultValue.trim()
      const instructions = field.instructions.trim()
      const groups: { field: string; operator: string; value: string }[][] = []
      const firstGroup = [
        readCondition(field.firstRule),
        ...field.extraRules.map(readCondition),
      ].filter((rule) => rule.field)
      if (firstGroup.length > 0) groups.push(firstGroup)
      for (const group of field.groups) {
        const rules = group.map(readCondition).filter((rule) => rule.field)
        if (rules.length > 0) groups.push(rules)
      }
      const widthRaw = field.width.trim()
      const width = widthRaw ? Number.parseInt(widthRaw, 10) : undefined
      const wrapperClass = field.wrapperClass.trim()
      const wrapperId = field.wrapperId.trim()
      const wrapper: Record<string, unknown> = {
        ...(width !== undefined && Number.isFinite(width) && width >= 1 && width <= 100
          ? { width }
          : {}),
        ...(wrapperClass ? { class: wrapperClass } : {}),
        ...(wrapperId ? { id: wrapperId } : {}),
      }
      if (!name) return null
      return {
        name,
        ...(label ? { label } : {}),
        type,
        ...(field.required ? { required: true } : {}),
        ...(defaultValue ? { defaultValue } : {}),
        ...(options
          ? {
              options: options
                .split(",")
                .map((value) => value.trim())
                .filter(Boolean),
            }
          : {}),
        ...(instructions ? { instructions } : {}),
        ...(groups.length > 0 ? { conditionalLogic: groups } : {}),
        ...(Object.keys(wrapper).length > 0 ? { wrapper } : {}),
      }
    })
    .filter(Boolean)
  return values as Record<string, unknown>[]
}

export function serializeLocation(groups: LocationRuleState[][]) {
  return groups
    .map((group) =>
      group
        .map((rule) => ({
          param: rule.param,
          operator: rule.operator || "==",
          value: rule.value.trim(),
        }))
        .filter((rule) => rule.param && rule.value),
    )
    .filter((group) => group.length > 0)
}
