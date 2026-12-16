// Server-side loader for Appearance → Widgets: the theme's areas with their blocks and revisions.
import { ACTIVE_THEME_MANIFEST, listWidgetAreas, type WidgetView } from "@wa/core"
import type { AdminContext } from "@/lib/admin"
import type { WidgetAreaData, WidgetsScreen } from "./types"

const blockOf = (widget: WidgetView): unknown[] => (widget.content ? [widget.content] : [])

export async function loadWidgetsScreen(admin: AdminContext): Promise<WidgetsScreen> {
  const rows = await listWidgetAreas(admin.ctx)
  const widths = new Map(
    (ACTIVE_THEME_MANIFEST.widgetAreas ?? []).map((area) => [area.id, area.width ?? "sm"]),
  )
  const areas: WidgetAreaData[] = rows.map((area) => ({
    name: area.name,
    label: area.label,
    description: area.description,
    width: widths.get(area.name) ?? (area.name === "_inactive" ? "full" : "sm"),
    revision: area.revision,
    widgets: area.widgets.flatMap(blockOf),
  }))
  return { areas }
}
