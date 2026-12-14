// Settings → Reading (docs/06 §11.3): field config and defaults.
// shortcut: `blog_public` already drives the site robots meta; the front page, feed
// and pagination fields wait for the theme and RSS phases.
import type { SettingDef } from "./settings-page"

export function readingFields(pages: { id: string; label: string }[]): SettingDef[] {
  const pageOptions = [
    { value: "", label: "None" },
    ...pages.map((page) => ({ value: page.id, label: page.label })),
  ]
  return [
    {
      key: "show_on_front",
      label: "Your homepage displays",
      type: "select",
      default: "posts",
      options: [
        { value: "posts", label: "Your latest posts" },
        { value: "page", label: "A static page" },
      ],
    },
    {
      key: "page_on_front",
      label: "Homepage",
      type: "select",
      default: "",
      options: pageOptions,
    },
    {
      key: "page_for_posts",
      label: "Posts page",
      type: "select",
      default: "",
      options: pageOptions,
    },
    {
      key: "posts_per_page",
      label: "Blog pages show at most",
      type: "text",
      default: 10,
      description: "Number of posts per archive page.",
    },
    {
      key: "posts_per_rss",
      label: "Syndication feeds show the most recent",
      type: "text",
      default: 10,
      description: "Number of posts in a feed.",
    },
    {
      key: "rss_use_excerpt",
      label: "For each post in a feed, include",
      type: "select",
      default: "full",
      options: [
        { value: "full", label: "Full text" },
        { value: "excerpt", label: "Excerpt" },
      ],
    },
    {
      key: "blog_public",
      label: "Search engine visibility",
      type: "checkbox",
      default: true,
      description: "When unchecked, search engines are asked not to index the site.",
    },
  ]
}
