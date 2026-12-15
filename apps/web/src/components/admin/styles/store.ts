// Nanostores shared by the Styles screen islands: token inputs publish overrides; the Svelte
// preview iframe and block preview subscribe to them without any manual DOM wiring.
import { atom } from "nanostores"

export const styleTokens = atom<Record<string, string>>({})

export function setStyleToken(key: string, value: string): void {
  const current = styleTokens.get()
  if (current[key] === value) return
  styleTokens.set({ ...current, [key]: value })
}

export type BlockPreviewState = {
  type: string
  style: Record<string, string>
}

export const blockPreview = atom<BlockPreviewState | null>(null)
export const backgroundMediaOpen = atom(false)
