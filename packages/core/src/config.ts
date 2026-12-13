import { z } from "zod"

/** Platform factory created by `node()` or `cloudflare()` (docs/02 §4). */
export interface PlatformFactory {
  readonly kind: "node" | "cloudflare"
  create(env?: unknown): Promise<unknown>
}

const platformFactory = z.custom<PlatformFactory>(
  (value) =>
    typeof value === "object" &&
    value !== null &&
    typeof (value as PlatformFactory).create === "function" &&
    ["node", "cloudflare"].includes((value as PlatformFactory).kind),
  { message: "platform must be a node() or cloudflare() factory" },
)

export const waConfigSchema = z.object({
  platform: platformFactory,
  siteUrl: z.string().url().optional(),
  trustedProxyHeaders: z.array(z.string()).optional(),
})

export type WaConfig = z.infer<typeof waConfigSchema>
export type WaConfigInput = z.input<typeof waConfigSchema>

/** Validates the project configuration at startup. */
export function defineConfig(config: WaConfigInput): WaConfig {
  return waConfigSchema.parse(config)
}
