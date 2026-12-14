// Settings → Security (CSP) (docs/06 §11.8): field config and defaults.
// shortcut: directives are validated and stored only; they are not sent as response
// headers and no nonce is generated yet. The violation table waits for `/wa-api/csp-report`.

import { msg } from "@wa/i18n"
import type { SettingDef } from "./settings-page"

const SOURCES = (directive: string): SettingDef => ({
  key: `csp_extra_${directive}`,
  label: `Allowed external sources: ${directive}`,
  type: "textarea",
  default: "",
  description: msg("One source per line, for example https://cdn.example.com."),
})

export const securityFields: SettingDef[] = [
  {
    key: "csp_mode",
    label: msg("Script Content Security Policy"),
    type: "select",
    default: "report",
    options: [
      { value: "report", label: msg("Report only") },
      { value: "enforce", label: msg("Enforce") },
      { value: "off", label: msg("Off") },
    ],
  },
  {
    key: "csp_admin_scripts",
    label: msg("Run scripts that administrators added to content"),
    type: "checkbox",
    default: false,
    description: msg("Required before 'unsafe-eval' may appear in any source list."),
  },
  SOURCES("connect-src"),
  SOURCES("font-src"),
  SOURCES("style-src"),
  SOURCES("img-src"),
  SOURCES("frame-src"),
  SOURCES("script-src"),
]
