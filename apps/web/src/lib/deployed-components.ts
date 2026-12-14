// Deployed (D) project components (docs/21 §2, §10): every `.astro` under `src/components` outside
// the app's internal admin/showcase/site folders is discoverable by build-time import.meta.glob.
// They are rendered by Astro and override any template component (T) with the same catalog name.
export interface DeployedComponent {
  name: string
  label: string
  path: string
  component: unknown
}

const modules = import.meta.glob(
  [
    "../components/**/*.astro",
    "!../components/admin/**",
    "!../components/ui-showcase/**",
    "!../components/site/**",
  ],
  { eager: true },
) as Record<string, { default: unknown }>

const byName = new Map<string, DeployedComponent>()
for (const [key, module] of Object.entries(modules).sort(([a], [b]) => a.localeCompare(b))) {
  const file = key.split("/").pop() ?? key
  const base = file.replace(/\.astro$/, "")
  if (!/^[A-Za-z][\w-]{0,62}$/.test(base)) continue
  const name = `site/${base}`
  if (!byName.has(name)) {
    byName.set(name, {
      name,
      label: base,
      path: key.replace(/^\.\.\//, "src/"),
      component: module.default,
    })
  }
}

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
  }))
}
