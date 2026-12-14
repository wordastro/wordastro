import { z } from "zod"
import { defineBlock } from "../define.ts"

/** Menu links rendered from a Menus record or location (docs/07 §5.5). */
export default defineBlock({
  name: "core/navigation",
  title: "Navigation",
  description: "A collection of links to navigate the site.",
  category: "theme",
  icon: "menu",
  keywords: ["menu", "links", "header", "nav"],
  version: 1,
  attrs: z.object({
    /** Menu id or location name ("primary", "footer"). */
    menuRef: z.string().trim().min(1).max(100).default("primary"),
    overlayMenu: z.enum(["never", "mobile", "always"]).default("mobile"),
    openSubmenusOnClick: z.boolean().default(false),
    showSubmenuIcon: z.boolean().default(true),
    orientation: z.enum(["horizontal", "vertical"]).default("horizontal"),
    justify: z.enum(["start", "center", "end", "between"]).default("start"),
    hasIcon: z.boolean().default(false),
    icon: z.enum(["hamburger", "chevron"]).default("hamburger"),
  }),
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
  example: { attrs: { menuRef: "primary" } },
})
