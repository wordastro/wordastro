/** Platform özelliği bu profilde kapalıyken fırlatılır. */
export class PlatformFeatureError extends Error {
  readonly feature: string

  constructor(feature: string, detail?: string) {
    super(`platform özelliği kapalı: ${feature}${detail ? ` (${detail})` : ""}`)
    this.name = "PlatformFeatureError"
    this.feature = feature
  }
}
