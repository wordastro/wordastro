import { z } from "zod"
import { defineBlock } from "../define.ts"

/** Sign-up, sign-in or sign-out form for the site auth routes. */
export default defineBlock({
  name: "core/auth",
  title: "Auth form",
  description: "A sign-up, sign-in or sign-out form.",
  category: "widgets",
  icon: "user-round",
  keywords: ["auth", "login", "register", "logout", "account"],
  version: 1,
  attrs: z.object({
    mode: z.enum(["register", "login", "logout"]).default("login"),
    nameLabel: z.string().trim().min(1).max(100).optional(),
    emailLabel: z.string().trim().min(1).max(100).optional(),
    passwordLabel: z.string().trim().min(1).max(100).optional(),
    submitLabel: z.string().trim().min(1).max(100).optional(),
  }),
  supports: { spacing: true, anchor: true, className: true },
  example: { attrs: { mode: "register" } },
})
