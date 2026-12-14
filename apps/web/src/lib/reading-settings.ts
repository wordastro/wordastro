// Settings → Reading (docs/06 §11.3): field config and defaults.
// shortcut: `blog_public` already drives the site robots meta; the front page, feed
// and pagination fields wait for the theme and RSS phases.

import { msg } from "@wa/i18n"
import type { SettingDef } from "./settings-page"

export function readingFields(pages: { id: string; label: string }[]): SettingDef[] {
  const pageOptions = [
    { value: "", label: msg("None") },
    ...pages.map((page) => ({ value: page.id, label: page.label })),
  ]
  return [
    {
      key: "show_on_front",
      label: msg("Your homepage displays"),
      type: "select",
      default: "posts",
      options: [
        { value: "posts", label: msg("Your latest posts") },
        { value: "page", label: msg("A static page") },
      ],
    },
    {
      key: "page_on_front",
      label: msg("Homepage"),
      type: "select",
      default: "",
      options: pageOptions,
    },
    {
      key: "page_for_posts",
      label: msg("Posts page"),
      type: "select",
      default: "",
      options: pageOptions,
    },
    {
      key: "posts_per_page",
      label: msg("Blog pages show at most"),
      type: "text",
      default: 10,
      description: msg("Number of posts per archive page."),
    },
    {
      key: "posts_per_rss",
      label: msg("Syndication feeds show the most recent"),
      type: "text",
      default: 10,
      description: msg("Number of posts in a feed."),
    },
    {
      key: "rss_use_excerpt",
      label: msg("For each post in a feed, include"),
      type: "select",
      default: "full",
      options: [
        { value: "full", label: msg("Full text") },
        { value: "excerpt", label: msg("Excerpt") },
      ],
    },
    {
      key: "blog_public",
      label: msg("Search engine visibility"),
      type: "checkbox",
      default: true,
      description: msg("When unchecked, search engines are asked not to index the site."),
    },
  ]
}
