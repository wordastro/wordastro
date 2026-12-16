// The form block stays free of @wa/core and the database: the app injects a resolver that loads
// the active definition by id, like `configureNavigation` for menus.
export interface DefinitionFormField {
  name: string
  type: string
  required?: boolean
  minLength?: number
  maxLength?: number
  min?: number
  max?: number
  pattern?: string
  options?: string[]
  hidden?: boolean
}

export interface DefinitionFormAction {
  public?: boolean
  access?: "public" | "member"
  steps: unknown[]
}

export interface DefinitionFormBody {
  id?: string
  collections: Record<string, { fields: DefinitionFormField[] }>
  actions: Record<string, DefinitionFormAction>
}

export type DefinitionFormResolver = (id: string) => Promise<DefinitionFormBody | null>

let resolver: DefinitionFormResolver | null = null
const warned = new Set<string>()

export function configureDefinitionForms(next: DefinitionFormResolver | null): void {
  resolver = next
}

function warnOnce(key: string, message: string): void {
  if (warned.has(key)) return
  warned.add(key)
  console.error(message)
}

export interface ResolvedDefinitionForm {
  id: string
  action: string
  fields: DefinitionFormField[]
}

/** The field list of the collection validated by the action of the active definition. */
export async function resolveDefinitionForm(
  id: string,
  actionName: string,
): Promise<ResolvedDefinitionForm | null> {
  if (!resolver) {
    warnOnce("resolver", "Definition form resolver is not configured")
    return null
  }
  let body: DefinitionFormBody | null
  try {
    body = await resolver(id)
  } catch (error) {
    console.error(`Definition "${id}" failed to resolve`, error)
    return null
  }
  if (!body) {
    warnOnce(`missing:${id}`, `Definition "${id}" is unknown or inactive; the form is hidden`)
    return null
  }
  const action = body.actions?.[actionName]
  if (!action) {
    warnOnce(`action:${id}:${actionName}`, `Definition "${id}" has no action "${actionName}"`)
    return null
  }
  if (action.access !== "public" && action.access !== "member" && action.public !== true) {
    return null
  }
  const validate = Array.isArray(action.steps)
    ? action.steps.find(
        (step): step is { validate: string } =>
          typeof step === "object" && step !== null && "validate" in step,
      )
    : undefined
  const collection = validate ? body.collections?.[validate.validate] : undefined
  if (!collection) {
    warnOnce(
      `collection:${id}:${actionName}`,
      `Definition "${id}" action "${actionName}" has no validated collection`,
    )
    return null
  }
  return { id, action: actionName, fields: collection.fields ?? [] }
}
