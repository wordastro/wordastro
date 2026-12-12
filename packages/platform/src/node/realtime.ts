import { PlatformFeatureError } from "../shared/errors.ts"
import type { Realtime, RealtimeRoom } from "../types/realtime.ts"

/** Yer tutucu: WebSocket odaları sonraki fazda (`ws`). */
export function createNodeRealtime(): Realtime {
  return {
    async join(): Promise<RealtimeRoom> {
      throw new PlatformFeatureError("realtime", "node profilinde WebSocket odaları henüz yok")
    },
  }
}
