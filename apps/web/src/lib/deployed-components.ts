// Deployed (D) project components (docs/21 §2, §10): the build-time `@wa/components` Vite plugin
// discovers every `.astro` under `src/components` (except app-internal folders), extracts its
// `interface Props` fields and slots, and imports the component through `virtual:wa-components`.
// They are rendered by Astro and override any template component (T) with the same catalog name.
import type { DiscoveredComponent } from "virtual:wa-components"
import { components as discovered } from "virtual:wa-components"

export interface DeployedComponent {
  name: string
  label: string
  group?: string
  path: string
  component: unknown
  props: DiscoveredComponent["props"]
  slots: string[]
}

const byName = new Map<string, DeployedComponent>(
  discovered.map((component) => [
    component.name,
    {
      name: component.name,
      label: component.label,
      ...(component.group ? { group: component.group } : {}),
      path: component.path,
      component: component.component,
      props: component.props,
      slots: component.slots,
    },
  ]),
)

export function deployedComponent(name: string): DeployedComponent | undefined {
  return byName.get(name)
}

export function deployedComponents(): DeployedComponent[] {
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function deployedComponentBlocks() {
  return deployedComponents().map((component) => ({
    name: component.name,
    title: component.label,
    description: `Deployed component ${component.path}`,
    fields: component.props.map((prop) => ({
      name: prop.name,
      type: prop.type,
      ...(prop.options ? { options: prop.options } : {}),
    })),
  }))
}
