import type { Platform } from "@wa/platform"

let resolvePlatform: (() => Promise<Platform>) | null = null

/** The host app registers its single platform instance here (one per process or isolate). */
export function configureContent(resolver: () => Promise<Platform> | Platform): void {
  resolvePlatform = async () => resolver()
}

export async function contentPlatform(): Promise<Platform> {
  if (!resolvePlatform) throw new Error("@wa/content is not configured: call configureContent()")
  return resolvePlatform()
}
