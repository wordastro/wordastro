import { PlatformFeatureError } from "../shared/errors.ts"
import type {
  ImageFormat,
  ImageTransformer,
  ImageTransformOptions,
} from "../types/image-transformer.ts"

const mime: Record<Exclude<ImageFormat, "auto">, ImageOutputOptions["format"]> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
}

export interface CloudflareImagesOptions {
  binding?: ImagesBinding
  /** `cf.image` for `transformUrl` (enabled by default). */
  cfImage?: boolean
}

function toOutput(options: ImageTransformOptions): ImageOutputOptions {
  const format = options.format && options.format !== "auto" ? mime[options.format] : "image/webp"
  return { format, quality: options.quality }
}

export function createCloudflareImages(options: CloudflareImagesOptions = {}): ImageTransformer {
  return {
    async transform(input: Uint8Array, transform: ImageTransformOptions = {}): Promise<Uint8Array> {
      if (!options.binding) {
        throw new PlatformFeatureError("images", "Images binding yok")
      }
      const stream = new Response(input as unknown as BodyInit).body
      if (!stream) throw new PlatformFeatureError("images", "could not read the input")
      const result = await options.binding
        .input(stream)
        .transform({
          width: transform.width,
          height: transform.height,
          fit: transform.fit === "fill" ? "squeeze" : transform.fit,
        })
        .output(toOutput(transform))
      return new Uint8Array(await result.response().arrayBuffer())
    },

    async transformUrl(url: string, transform: ImageTransformOptions = {}): Promise<Response> {
      if (options.cfImage === false) {
        throw new PlatformFeatureError("images", "cf.image is disabled")
      }
      return fetch(url, {
        cf: {
          image: {
            width: transform.width,
            height: transform.height,
            fit: transform.fit === "fill" ? "squeeze" : transform.fit,
            quality: transform.quality,
            format: transform.format === "auto" ? undefined : transform.format,
          },
        },
      })
    },
  }
}
