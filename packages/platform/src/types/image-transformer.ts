export type ImageFormat = "auto" | "webp" | "avif" | "jpeg" | "png"

export interface ImageTransformOptions {
  width?: number
  height?: number
  fit?: "cover" | "contain" | "fill"
  format?: ImageFormat
  quality?: number
}

export interface ImageTransformer {
  /** Görsel baytlarını dönüştürür; özellik kapalıysa `PlatformFeatureError` fırlatır. */
  transform(input: Uint8Array, options?: ImageTransformOptions): Promise<Uint8Array>
  /** URL tabanlı dönüşüm (Cloudflare `cf.image`); desteklenmiyorsa tanımsız. */
  transformUrl?(url: string, options?: ImageTransformOptions): Promise<Response>
}
