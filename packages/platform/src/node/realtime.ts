import { PlatformFeatureError } from "../shared/errors.ts"
import type { Realtime, RealtimeRoom } from "../types/realtime.ts"

/** Placeholder: WebSocket rooms arrive in a later phase (`ws`). */
export function createNodeRealtime(): Realtime {
  return {
    async join(): Promise<RealtimeRoom> {
      throw new PlatformFeatureError(
        "realtime",
        "WebSocket rooms are not available on the node profile yet",
      )
    },
  }
}
