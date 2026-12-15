// Built-in theme template parts (Header/Footer/Sidebar) listed in the Patterns screen.
import type { PatternView } from "@wa/core"
import { richText, themeNode } from "./theme-helpers"

export type ThemeTemplatePart = PatternView & { area: string }

export const themeParts = [
  {
    id: "theme-part-header-large",
    slug: "header-large-title",
    title: "Header with large title",
    description: "A spacious site header with a large title and navigation row.",
    synced: false,
    keywords: [],
    categories: ["Header"],
    source: "theme",
    area: "header",
    createdAt: "",
    updatedAt: "",
    content: [
      themeNode(
        "core/group",
        "tp-hl",
        { tagName: "div" },
        "flex flex-wrap items-center justify-between gap-4 border-b border-current px-6 py-8",
        [
          themeNode(
            "core/heading",
            "tp-hl-h",
            { level: 1, text: richText("My site") },
            "text-4xl font-bold tracking-tight",
          ),
          themeNode(
            "core/paragraph",
            "tp-hl-nav",
            { text: richText("Home   About   Stories   Contact") },
            "text-sm",
          ),
        ],
      ),
    ],
  },
  {
    id: "theme-part-header",
    slug: "header",
    title: "Header",
    description: "A compact header with the site title and navigation links.",
    synced: false,
    keywords: [],
    categories: ["Header"],
    source: "theme",
    area: "header",
    createdAt: "",
    updatedAt: "",
    content: [
      themeNode(
        "core/group",
        "tp-h",
        { tagName: "div" },
        "flex flex-wrap items-center justify-between gap-3 border-b border-current px-6 py-4",
        [
          themeNode(
            "core/paragraph",
            "tp-h-title",
            { text: richText("My site") },
            "text-lg font-semibold",
          ),
          themeNode(
            "core/paragraph",
            "tp-h-nav",
            { text: richText("Home   About   Contact") },
            "text-sm",
          ),
        ],
      ),
    ],
  },
  {
    id: "theme-part-footer-columns",
    slug: "footer-columns",
    title: "Footer Columns",
    description: "A footer with two columns of short notes.",
    synced: false,
    keywords: [],
    categories: ["Footer"],
    source: "theme",
    area: "footer",
    createdAt: "",
    updatedAt: "",
    content: [
      themeNode(
        "core/group",
        "tp-fc",
        { tagName: "div" },
        "grid gap-6 border-t border-current px-6 py-8 md:grid-cols-2",
        [
          themeNode(
            "core/paragraph",
            "tp-fc-p1",
            { text: richText("Built with care. All rights reserved.") },
            "text-sm",
          ),
          themeNode(
            "core/paragraph",
            "tp-fc-p2",
            { text: richText("Links: Home · About · Contact") },
            "text-sm",
          ),
        ],
      ),
    ],
  },
  {
    id: "theme-part-sidebar",
    slug: "sidebar",
    title: "Sidebar",
    description: "A simple sidebar with a heading and short list.",
    synced: false,
    keywords: [],
    categories: ["General"],
    source: "theme",
    area: "general",
    createdAt: "",
    updatedAt: "",
    content: [
      themeNode("core/group", "tp-side", { tagName: "div" }, "flex flex-col gap-3 px-4 py-6", [
        themeNode(
          "core/heading",
          "tp-side-h",
          { level: 3, text: richText("More to explore") },
          "text-lg font-semibold",
        ),
        themeNode(
          "core/paragraph",
          "tp-side-p",
          { text: richText("Add links or recent posts to this sidebar area.") },
          "text-sm",
        ),
      ]),
    ],
  },
] as ThemeTemplatePart[]
