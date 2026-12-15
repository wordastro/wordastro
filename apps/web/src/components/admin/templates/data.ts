// Built-in template definitions and Add Template options.
export const DEFAULT_TEMPLATES = [
  {
    slug: "all-archives",
    title: "All Archives",
    description:
      "Displays any archive, including posts by a single author, category, tag, taxonomy, custom post type, and date. This template will serve as a fallback when more specific templates (e.g. Category or Tag) cannot be found.",
  },
  {
    slug: "home",
    title: "Blog Home",
    description:
      'Displays the latest posts as either the site homepage or as the "Posts page" as defined under reading settings. If it exists, the Front Page template overrides this template when posts are shown on the homepage.',
  },
  {
    slug: "index",
    title: "Index",
    description:
      "Used as a fallback template for all pages when a more specific template is not defined.",
  },
  { slug: "page-no-title", title: "Page No Title", description: "" },
  {
    slug: "404",
    title: "Page: 404",
    description:
      "Displays when a visitor views a non-existent page, such as a dead link or a mistyped URL.",
  },
  {
    slug: "page",
    title: "Pages",
    description:
      "Displays a static page unless a custom template has been applied to that page or a dedicated template exists.",
  },
  { slug: "search", title: "Search Results", description: "" },
  { slug: "single", title: "Single Posts", description: "" },
]

export const ADD_OPTIONS = [
  "Front Page",
  "Pages",
  "Author Archives",
  "Category Archives",
  "Date Archives",
  "Tag Archives",
  "Single item: Post",
  "Custom template",
]
