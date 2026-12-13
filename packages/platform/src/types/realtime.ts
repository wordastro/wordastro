export interface RealtimeRoom {
  broadcast(message: unknown): void
  close(): void
}

export interface Realtime {
  /** Joins a room; throws `PlatformFeatureError` when the feature is disabled. */
  join(room: string, clientId: string): Promise<RealtimeRoom>
}
