// Server-side loader for Appearance → Widgets: the theme's areas with their blocks and revisions.
import { listWidgetAreas, type WidgetView } from "@wa/core"
import type { AdminContext } from "@/lib/admin"
import type { WidgetAreaData, WidgetsScreen } from "./types"

const blockOf = (widget: WidgetView): unknown[] => (widget.content ? [widget.content] : [])

export async function loadWidgetsScreen(admin: AdminContext): Promise<WidgetsScreen> {
  const rows = await listWidgetAreas(admin.ctx)
  const areas: WidgetAreaData[] = rows.map((area) => ({
    name: area.name,
    label: area.label,
    description: area.description,
    width: area.width,
    revision: area.revision,
    widgets: area.widgets.flatMap(blockOf),
  }))
  return { areas }
}
