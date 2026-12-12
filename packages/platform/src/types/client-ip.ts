export interface ClientIp {
  /** İstemci IP'si; güvenilir başlık yoksa null. */
  from(headers: Headers): string | null
}
