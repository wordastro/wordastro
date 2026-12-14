// Template component renderer injection (docs/21 §4): `@wa/blocks` stays free of database and
// component-template imports; the host app registers a renderer that turns a catalog block into
// escaped HTML using the stored template document.
export type TemplateComponentRenderer = (
  type: string,
  props: Record<string, unknown>,
  slots: Record<string, string>,
) => string | null | Promise<string | null>

let renderer: TemplateComponentRenderer | null = null

export function configureTemplateComponents(next: TemplateComponentRenderer | null): void {
  renderer = next
}

export async function renderTemplateComponent(
  type: string,
  props: Record<string, unknown>,
  slots: Record<string, string>,
): Promise<string | null> {
  if (!renderer) return null
  try {
    return await renderer(type, props, slots)
  } catch (error) {
    console.error(`Template component "${type}" failed to render`, error)
    return null
  }
}
