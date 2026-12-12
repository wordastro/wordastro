export interface RealtimeRoom {
  broadcast(message: unknown): void
  close(): void
}

export interface Realtime {
  /** Odaya katılır; özellik kapalıysa `PlatformFeatureError` fırlatır. */
  join(room: string, clientId: string): Promise<RealtimeRoom>
}
