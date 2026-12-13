export interface ClientIp {
  /** Client IP; null when no trusted header is present. */
  from(headers: Headers): string | null
}
