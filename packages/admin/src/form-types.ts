// Configuration types for `WaSettingsForm` (docs/17 §5.4).

export interface SettingsField {
  name: string
  label: string
  type: "text" | "email" | "textarea" | "select" | "checkbox"
  value?: unknown
  options?: { value: string; label: string }[]
  description?: string
}

export interface SettingsNotice {
  kind: "success" | "error"
  message: string
}
