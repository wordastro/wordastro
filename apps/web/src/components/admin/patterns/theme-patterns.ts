// Built-in read-only theme patterns shown alongside stored user patterns.
import type { PatternView } from "@wa/core"
import { richText, themeNode } from "./theme-helpers"

export const themePatterns: PatternView[] = [
  {
    id: "theme-about",
    slug: "about-row",
    title: "About Row",
    description: "A short introduction with heading and supporting text.",
    synced: false,
    keywords: [],
    categories: ["About"],
    source: "theme",
    createdAt: "",
    updatedAt: "",
    content: [
      themeNode(
        "core/group",
        "tp-about",
        { tagName: "div" },
        "grid gap-6 px-6 py-10 md:grid-cols-2",
        [
          themeNode(
            "core/heading",
            "tp-about-h",
            { level: 2, text: richText("About us") },
            "text-3xl font-bold",
          ),
          themeNode(
            "core/paragraph",
            "tp-about-p",
            {
              text: richText(
                "Tell visitors who you are and what your site is about. Keep it short and welcoming.",
              ),
            },
            "text-base leading-relaxed",
          ),
        ],
      ),
    ],
  },
  {
    id: "theme-banner",
    slug: "hero-banner",
    title: "Hero Banner",
    description: "A bold opening section for the top of a page.",
    synced: false,
    keywords: [],
    categories: ["Banners"],
    source: "theme",
    createdAt: "",
    updatedAt: "",
    content: [
      themeNode(
        "core/group",
        "tp-banner",
        { tagName: "div" },
        "flex flex-col items-center gap-4 px-6 py-16 text-center",
        [
          themeNode(
            "core/heading",
            "tp-banner-h",
            { level: 1, text: richText("Welcome to our site") },
            "text-4xl font-bold sm:text-5xl",
          ),
          themeNode(
            "core/paragraph",
            "tp-banner-p",
            {
              text: richText("Share what makes your work special and invite visitors to explore."),
            },
            "max-w-xl text-base leading-relaxed",
          ),
        ],
      ),
    ],
  },
  {
    id: "theme-cta",
    slug: "call-to-action",
    title: "Call to Action",
    description: "A focused prompt with a short invite.",
    synced: false,
    keywords: [],
    categories: ["Call to action"],
    source: "theme",
    createdAt: "",
    updatedAt: "",
    content: [
      themeNode(
        "core/group",
        "tp-cta",
        { tagName: "div" },
        "flex flex-col gap-3 border border-current px-6 py-10",
        [
          themeNode(
            "core/heading",
            "tp-cta-h",
            { level: 2, text: richText("Ready for the next step?") },
            "text-2xl font-bold",
          ),
          themeNode(
            "core/paragraph",
            "tp-cta-p",
            {
              text: richText(
                "Add a short supporting sentence and invite visitors to get in touch.",
              ),
            },
            "text-base",
          ),
        ],
      ),
    ],
  },
  {
    id: "theme-features",
    slug: "feature-columns",
    title: "Feature Columns",
    description: "Three side-by-side feature columns.",
    synced: false,
    keywords: [],
    categories: ["Featured"],
    source: "theme",
    createdAt: "",
    updatedAt: "",
    content: [
      themeNode(
        "core/group",
        "tp-features",
        { tagName: "div" },
        "grid gap-6 px-6 py-10 md:grid-cols-3",
        [
          themeNode(
            "core/heading",
            "tp-features-h",
            { level: 2, text: richText("Features") },
            "text-2xl font-bold",
          ),
          themeNode("core/paragraph", "tp-features-p1", {
            text: richText("Describe the first feature and the value it brings."),
          }),
          themeNode("core/paragraph", "tp-features-p2", {
            text: richText("Describe the second feature and why visitors will love it."),
          }),
          themeNode("core/paragraph", "tp-features-p3", {
            text: richText("Describe the third feature with a clear benefit."),
          }),
        ],
      ),
    ],
  },
  {
    id: "theme-contact",
    slug: "contact-details",
    title: "Contact Details",
    description: "A simple contact information layout.",
    synced: false,
    keywords: [],
    categories: ["Contact"],
    source: "theme",
    createdAt: "",
    updatedAt: "",
    content: [
      themeNode("core/group", "tp-contact", { tagName: "div" }, "flex flex-col gap-3 px-6 py-10", [
        themeNode(
          "core/heading",
          "tp-contact-h",
          { level: 2, text: richText("Get in touch") },
          "text-2xl font-bold",
        ),
        themeNode("core/paragraph", "tp-contact-p", {
          text: richText("Add your email address, phone number and opening hours here."),
        }),
      ]),
    ],
  },
  {
    id: "theme-footer",
    slug: "footer-row",
    title: "Footer Row",
    description: "A compact footer with site title and note.",
    synced: false,
    keywords: [],
    categories: ["Footers"],
    source: "theme",
    createdAt: "",
    updatedAt: "",
    content: [
      themeNode(
        "core/group",
        "tp-footer",
        { tagName: "div" },
        "flex flex-wrap items-center justify-between gap-2 border-t border-current px-6 py-6",
        [
          themeNode("core/paragraph", "tp-footer-p", { text: richText("Built with care.") }),
          themeNode(
            "core/paragraph",
            "tp-footer-note",
            { text: richText("All rights reserved.") },
            "text-sm",
          ),
        ],
      ),
    ],
  },
]
