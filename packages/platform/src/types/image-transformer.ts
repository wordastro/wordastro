export type ImageFormat = "auto" | "webp" | "avif" | "jpeg" | "png"

export interface ImageTransformOptions {
  width?: number
  height?: number
  fit?: "cover" | "contain" | "fill"
  format?: ImageFormat
  quality?: number
}

export interface ImageTransformer {
  /** Transforms image bytes; throws `PlatformFeatureError` when the feature is disabled. */
  transform(input: Uint8Array, options?: ImageTransformOptions): Promise<Uint8Array>
  /** URL-based transform (Cloudflare `cf.image`); undefined when unsupported. */
  transformUrl?(url: string, options?: ImageTransformOptions): Promise<Response>
}
