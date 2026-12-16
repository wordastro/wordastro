import { nowIso, options as optionsTable, providers, ulid } from "@wa/db"
import type { WaDatabaseClient } from "@wa/platform"
import { eq, like } from "drizzle-orm"
import { z } from "zod"
import {
  type ConformanceFailure,
  type ConformanceResult,
  runConformance,
} from "../contracts/conformance.ts"
import { type ContractDefinition, ProviderError } from "../contracts/types.ts"
import type { ProviderImpl, ProviderRegistry } from "./registry.ts"

/** Contract reference: `<contract-id>@<major>`, for example `email@1`. */
const CONTRACT_REF = /^([a-z][a-z0-9-]*)@([1-9][0-9]*)$/
export const MAX_MANIFEST_PROVIDES = 20

type OperationImpl = (input: unknown) => Promise<unknown>

const operationSchema = z.custom<OperationImpl>((value) => typeof value === "function", {
  message: "Provider operation must be a function",
})

/** Sandboxed manifest `provides`: contract refs only (plugin.md §5, manifest §9.1). */
export const manifestProvidesSchema = z
  .array(z.string().regex(CONTRACT_REF, "Invalid contract reference"))
  .max(MAX_MANIFEST_PROVIDES)
  .refine((refs) => new Set(refs).size === refs.length, {
    message: "Duplicate contract reference",
  })

/** Native `definePlugin({ provides })`: contract ref -> operation implementations. */
export const nativeProvidesSchema = z.record(
  z.string().regex(CONTRACT_REF, "Invalid contract reference"),
  z.record(z.string().min(1), operationSchema),
)

export type NativeProvides = z.infer<typeof nativeProvidesSchema>

export interface ResolvedProvide {
  ref: string
  contract: ContractDefinition
}

/** Resolves each provided ref, rejecting unknown contracts and unsupported majors. */
export function validateProvides(
  registry: ProviderRegistry,
  refs: readonly string[],
): ResolvedProvide[] {
  return refs.map((ref) => {
    const match = CONTRACT_REF.exec(ref)
    if (!match) {
      throw new ProviderError(
        "CONTRACT_VERSION_UNSUPPORTED",
        `Unsupported contract reference: ${ref}`,
      )
    }
    const id = match[1] ?? ""
    const contract = registry.contract(id)
    if (!contract) {
      throw new ProviderError("CONTRACT_VERSION_UNSUPPORTED", `Unknown contract: ${ref}`)
    }
    if (contract.version !== Number(match[2])) {
      throw new ProviderError("CONTRACT_VERSION_UNSUPPORTED", `Unsupported version: ${ref}`)
    }
    return { ref, contract }
  })
}

type BatchClient = { batch(items: readonly unknown[]): Promise<unknown[]> }

async function runBatch(db: WaDatabaseClient, items: readonly unknown[]): Promise<void> {
  if (items.length === 0) return
  await (db as unknown as BatchClient).batch(items)
}

function optionProvider(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) return value
  if (value && typeof value === "object") {
    const record = value as { providerId?: unknown; id?: unknown }
    if (typeof record.providerId === "string") return record.providerId
    if (typeof record.id === "string") return record.id
  }
  return null
}

interface PassedProvide {
  ref: string
  contract: ContractDefinition
  impl: ProviderImpl
}

/**
 * Validates, conformance-tests and registers every provider a native plugin offers.
 * All-or-nothing: no registry entry or `providers` row is written when any check fails.
 */
export async function registerPluginProviders(
  registry: ProviderRegistry,
  db: WaDatabaseClient,
  pluginId: string,
  provides: NativeProvides,
): Promise<void> {
  const parsed = nativeProvidesSchema.parse(provides)
  const entries = validateProvides(registry, Object.keys(parsed))
  const failures: string[] = []
  const passed: PassedProvide[] = []

  for (const { ref, contract } of entries) {
    const impl = parsed[ref] ?? {}
    const result: ConformanceResult = await runConformance(contract, impl)
    const caseFailures: ConformanceFailure[] = [...result.failures]
    for (const operation of Object.keys(contract.operations)) {
      if (typeof impl[operation] !== "function") {
        const message = `Missing operation: ${operation}`
        if (!caseFailures.some((failure) => failure.message === message)) {
          caseFailures.push({ case: operation, message })
        }
      }
    }
    if (caseFailures.length > 0) {
      for (const failure of caseFailures) {
        failures.push(`${ref}: ${failure.case}: ${failure.message}`)
      }
      continue
    }
    passed.push({ ref, contract, impl })
  }

  if (failures.length > 0) {
    throw new ProviderError(
      "CONTRACT_CONFORMANCE_FAILED",
      `Conformance failed: ${failures.join("; ")}`,
    )
  }

  const now = nowIso()
  const conformanceResult = { ok: true, failures: [] }
  const writes = passed.map(({ contract }) =>
    db
      .insert(providers)
      .values({
        id: ulid(),
        pluginId,
        contract: contract.id,
        major: contract.version,
        kind: "native",
        status: "active",
        conformanceAt: now,
        conformanceResult,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [providers.pluginId, providers.contract, providers.major],
        set: {
          kind: "native",
          status: "active",
          conformanceAt: now,
          conformanceResult,
          updatedAt: now,
        },
      }),
  )
  await runBatch(db, writes)
  for (const { ref, impl } of passed) registry.register(ref, pluginId, impl)
}

/**
 * Removes a plugin's providers from the registry, disables its rows and clears
 * `provider:<ref>` options that selected it so callers fall back to the built-in default.
 */
export async function unregisterPluginProviders(
  registry: ProviderRegistry,
  db: WaDatabaseClient,
  pluginId: string,
): Promise<void> {
  for (const contract of registry.contracts()) {
    const ref = `${contract.id}@${contract.version}`
    if (registry.providerIds(ref).includes(pluginId)) registry.unregister(ref, pluginId)
  }

  const rows = await db
    .select({ key: optionsTable.key, value: optionsTable.value })
    .from(optionsTable)
    .where(like(optionsTable.key, "provider:%"))
  const now = nowIso()
  const writes: unknown[] = [
    db
      .update(providers)
      .set({ status: "disabled", updatedAt: now })
      .where(eq(providers.pluginId, pluginId)),
  ]
  for (const row of rows) {
    if (optionProvider(row.value) === pluginId) {
      writes.push(db.delete(optionsTable).where(eq(optionsTable.key, row.key)))
    }
  }
  await runBatch(db, writes)
}
