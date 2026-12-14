// Settings → Privacy (docs/06 §11.7): field config and defaults.
// shortcut: choosing an existing page is stored now; the guided "Create a new
// Privacy Policy page" draft and the plugin policy guide wait for the plugin phase.

import { msg } from "@wa/i18n"
import type { SettingDef } from "./settings-page"

export const privacyFields: SettingDef[] = [
  {
    key: "page_for_privacy_policy",
    label: msg("Change your Privacy Policy page"),
    type: "text",
    default: "",
    description: msg("Page ID; the page picker arrives with the Privacy Policy draft flow."),
  },
]
