export interface Secrets {
  get(name: string): Promise<string | undefined>
  require(name: string): Promise<string>
  /** `WA_ENCRYPTION_KEY` listesi; ilk anahtar aktiftir (rotasyon). */
  encryptionKeys(): Promise<readonly string[]>
  activeEncryptionKey(): Promise<string>
}
