/** Thrown when a platform feature is disabled in this profile. */
export class PlatformFeatureError extends Error {
  readonly feature: string

  constructor(feature: string, detail?: string) {
    super(`platform feature disabled: ${feature}${detail ? ` (${detail})` : ""}`)
    this.name = "PlatformFeatureError"
    this.feature = feature
  }
}
