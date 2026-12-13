import { PlatformFeatureError } from "../shared/errors.ts"
import type { Realtime, RealtimeRoom } from "../types/realtime.ts"

/** Yer tutucu: Durable Objects + WebSocket sonraki fazda. */
export function createCloudflareRealtime(): Realtime {
  return {
    async join(): Promise<RealtimeRoom> {
      throw new PlatformFeatureError("realtime", "Durable Objects rooms are not available yet")
    },
  }
}
