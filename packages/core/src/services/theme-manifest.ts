// Theme manifest fields read by widget area sync and the editor (docs/12 §2).
import { z } from "zod"

export const WIDGET_AREA_WIDTHS = ["xs", "sm", "md", "lg", "full"] as const

export const themeWidgetAreaSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z][a-z0-9-]*$/)
    .max(64),
  label: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
  width: z.enum(WIDGET_AREA_WIDTHS).optional(),
})

export type ThemeWidgetArea = z.infer<typeof themeWidgetAreaSchema>

/** `package.json` → `wa.theme` (docs/12 §2). */
export interface ThemeManifest {
  name: string
  title: string
  description?: string
  version?: string
  widgetAreas?: ThemeWidgetArea[]
  widgetAreaMap?: Record<string, string>
}

export const ACTIVE_THEME = "twentyfive"

/** Active theme manifest: the bundled twentyfive theme's declared widget areas (docs/12 §2). */
export const ACTIVE_THEME_MANIFEST: ThemeManifest = {
  name: "twentyfive",
  title: "Twenty Five",
  widgetAreas: [
    {
      id: "sidebar",
      label: "Sidebar",
      description: "Side column of posts and archive pages",
      width: "sm",
    },
    { id: "footer", label: "Footer", description: "Site footer widgets", width: "full" },
  ],
}
