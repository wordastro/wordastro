// Block document format (docs/07 §2): an array of block nodes stored in `entries.content`.
import { z } from "zod"

/** Stays under the D1 row limit (docs/07 §2). */
export const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024
export const MAX_DEPTH = 32

/** Structured style object (docs/08 §3); `@wa/style` turns it into classes. */
export type StyleValue = string | { [key: string]: StyleValue }
const styleValue: z.ZodType<StyleValue> = z.lazy(() =>
  z.union([
    z.string().max(120),
    z.record(
      z
        .string()
        .regex(/^[a-zA-Z0-9]+$/)
        .max(40),
      styleValue,
    ),
  ]),
)
export const styleSchema = z.record(
  z
    .string()
    .regex(/^[a-zA-Z]+$/)
    .max(40),
  styleValue,
)

export interface BlockNode {
  _type: string
  _key: string
  _version: number
  attrs: Record<string, unknown>
  style?: Record<string, StyleValue>
  className?: string
  children?: BlockNode[]
  /** Named slots for template components (docs/21 §4); `children` is the default slot. */
  slots?: Record<string, BlockNode[]>
  /** Editor metadata: custom name, lock, hidden and note flags (docs/07 §4). */
  name?: string
  locked?: boolean
  hidden?: boolean
  note?: string
}

/** The envelope every stored block shares; `attrs` and `children` are checked per block. */
export const blockEnvelopeSchema = z.object({
  _type: z
    .string()
    .regex(/^[a-z0-9-]+\/[A-Za-z][A-Za-z0-9-]*$/)
    .max(100),
  // Missing or malformed keys are replaced by validateDocument, not rejected.
  _key: z.unknown().optional(),
  _version: z.number().int().min(1).default(1),
  attrs: z.record(z.string(), z.unknown()).default({}),
  style: styleSchema.optional(),
  className: z.string().max(500).optional(),
  children: z.array(z.unknown()).max(1_000).optional(),
  slots: z.record(z.string().max(64), z.array(z.unknown()).max(1_000)).optional(),
  name: z.string().max(200).optional(),
  locked: z.boolean().optional(),
  hidden: z.boolean().optional(),
  note: z.string().max(2000).optional(),
})

export const documentBytes = (blocks: unknown) =>
  new TextEncoder().encode(JSON.stringify(blocks) ?? "").byteLength
