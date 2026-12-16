// Shared shapes of the Appearance → Widgets screen (docs/18 §2, §6.3).
export interface WidgetAreaData {
  name: string
  label: string
  description: string | null
  width: string
  revision: number
  widgets: unknown[]
}

export interface WidgetsScreen {
  areas: WidgetAreaData[]
}
