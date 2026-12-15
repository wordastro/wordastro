// Fixed texts of the AI surfaces (docs/09 §2.1–2.7), marked for the catalog.
import { msg } from "@wa/i18n"

/** Shown instead of a reply while no AI provider is set up. */
export const NO_PROVIDER = msg("No AI provider configured.")

export const BUILD_STEPS = [
  msg("Planned your site"),
  msg("Applied button styles"),
  msg("Applied fonts"),
  msg("Applied color theme"),
  msg("Created initial layout and pages"),
  msg("Applied images"),
]

export const NEXT_STEPS = [
  msg("Customize colors"),
  msg("Change page layout"),
  msg("Choose new fonts"),
  msg("Add new page"),
  msg("Add new post"),
  msg("Add new section"),
  msg("What else can you do?"),
]

export const STARTERS = [
  msg("Create a bakery site"),
  msg("Design a portfolio"),
  msg("Launch a nonprofit site"),
  msg("Start a travel blog"),
  msg("Showcase a photography portfolio"),
  msg("Launch a coaching business site"),
]

export interface ChatMessage {
  from: "user" | "assistant"
  text: string
}

export type BuilderView = "start" | "chat" | "summary" | "generating"

/** Reference sample conversation shown for `?view=chat` and `?view=summary` (layout preview). */
export const SAMPLE_CHAT: ChatMessage[] = [
  {
    from: "user",
    text: "Make a website for Ridgeline Breakfast Burritos: a take-out breakfast spot with a small shop, some wholesale accounts, and online orders.",
  },
  {
    from: "assistant",
    text: "What site title should appear in your website's browser tab and search results: “Ridgeline Breakfast Burritos” or another title?",
  },
  { from: "user", text: "you nailed it, let's go" },
]
