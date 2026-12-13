import { PlatformFeatureError } from "../shared/errors.ts"
import type { ImageTransformer, ImageTransformOptions } from "../types/image-transformer.ts"

interface SharpPipeline {
  resize(options: { width?: number; height?: number; fit?: string }): SharpPipeline
  toFormat(format: string, options?: { quality?: number }): SharpPipeline
  toBuffer(): Promise<Uint8Array>
}

type SharpFactory = (input: Uint8Array) => SharpPipeline

let sharpFactory: SharpFactory | null | undefined

/** `sharp` is optional: when missing the feature turns off instead of crashing. */
export async function loadSharp(): Promise<SharpFactory | null> {
  if (sharpFactory !== undefined) return sharpFactory
  try {
    const module = (await import(/* @vite-ignore */ "sharp" as string)) as unknown as {
      default: SharpFactory
    }
    sharpFactory = module.default
  } catch {
    sharpFactory = null
  }
  return sharpFactory
}

export function createNodeImageTransformer(sharp: SharpFactory | null): ImageTransformer {
  return {
    async transform(input: Uint8Array, options: ImageTransformOptions = {}): Promise<Uint8Array> {
      if (!sharp) throw new PlatformFeatureError("images", "sharp is not installed")
      let pipeline = sharp(input)
      if (options.width || options.height) {
        pipeline = pipeline.resize({
          width: options.width,
          height: options.height,
          fit: options.fit ?? "cover",
        })
      }
      if (options.format && options.format !== "auto") {
        pipeline = pipeline.toFormat(options.format, { quality: options.quality })
      }
      return pipeline.toBuffer()
    },
  }
}
