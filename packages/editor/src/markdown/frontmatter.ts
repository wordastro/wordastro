// The Code view frontmatter helpers live in `@wa/blocks` so the server export endpoint and the
// editor share the exact same format (docs/21 §9.1).
export {
  type FrontMatterField,
  formatFrontMatter,
  parseFrontMatter,
} from "@wa/blocks"
