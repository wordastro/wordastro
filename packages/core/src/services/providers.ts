import { auditLog, nowIso, options as optionsTable, ulid } from "@wa/db"
import { z } from "zod"
import type { ContractDefinition, ContractFailMode, ContractMode } from "../contracts/types.ts"
import { type ProviderRegistry, providerRegistryFor } from "../providers/registry.ts"
import { invalidate, parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"

export interface ProviderSummary {
  ref: string
  mode: ContractMode
  failMode: ContractFailMode
  operations: string[]
  providers: string[]
  active: string | null
}

export interface ProviderDescription extends Omit<ProviderSummary, "operations"> {
  operations: Record<string, { input: Record<string, unknown>; output: Record<string, unknown> }>
}

export const providerSelectSchema = z.object({
  providerId: z.string().trim().min(1).max(100),
})

const CONTRACT_REF = /^([a-z0-9_-]+)@(\d+)$/

function refOf(contract: ContractDefinition): string {
  return `${contract.id}@${contract.version}`
}

function contractOf(registry: ProviderRegistry, ref: string): ContractDefinition | undefined {
  const match = CONTRACT_REF.exec(ref)
  if (!match) return undefined
  const contract = registry.contract(match[1] ?? "")
  if (!contract || contract.version !== Number(match[2])) return undefined
  return contract
}

function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const result = z.toJSONSchema(schema) as Record<string, unknown>
  delete result.$schema
  return result
}

/** Contracts with their mode, registered providers and active provider (docs/10 §16). */
export async function listProviders(ctx: ServiceContext): Promise<ProviderSummary[]> {
  requireCan(ctx, "settings:manage")
  const registry = providerRegistryFor(ctx.platform)
  const binding = registry.bind(ctx.platform)
  await registry.ready()
  return await Promise.all(
    registry.contracts().map(async (contract) => {
      const ref = refOf(contract)
      return {
        ref,
        mode: contract.mode,
        failMode: contract.failMode,
        operations: Object.keys(contract.operations),
        providers: registry.providerIds(ref),
        active: await binding.active(contract.id),
      }
    }),
  )
}

/** One contract with the JSON Schema of every operation input and output. */
export async function describeProvider(
  ctx: ServiceContext,
  ref: string,
): Promise<ProviderDescription> {
  requireCan(ctx, "settings:manage")
  const registry = providerRegistryFor(ctx.platform)
  await registry.ready()
  const contract = contractOf(registry, ref)
  if (!contract) {
    throw new ServiceError(404, "CONTRACT_VERSION_UNSUPPORTED", `Unsupported contract: ${ref}`)
  }
  const binding = registry.bind(ctx.platform)
  const operations = Object.fromEntries(
    Object.entries(contract.operations).map(([name, operation]) => [
      name,
      { input: jsonSchema(operation.input), output: jsonSchema(operation.output) },
    ]),
  )
  return {
    ref,
    mode: contract.mode,
    failMode: contract.failMode,
    operations,
    providers: registry.providerIds(ref),
    active: await binding.active(contract.id),
  }
}

/** Picks the active provider for one contract (option `provider:<id>@<version>` plus audit). */
export async function selectProvider(
  ctx: ServiceContext,
  ref: string,
  providerId: string,
): Promise<ProviderSummary> {
  const user = requireCan(ctx, "settings:manage")
  const registry = providerRegistryFor(ctx.platform)
  await registry.ready()
  const contract = contractOf(registry, ref)
  if (!contract) {
    throw new ServiceError(404, "CONTRACT_VERSION_UNSUPPORTED", `Unsupported contract: ${ref}`)
  }
  const value = parseInput(providerSelectSchema, { providerId }).providerId
  let providers = registry.providerIds(ref)
  if (!providers.includes(value)) {
    await registry.refresh()
    providers = registry.providerIds(ref)
  }
  if (!providers.includes(value)) {
    throw new ServiceError(
      422,
      "PROVIDER_UNAVAILABLE",
      `Provider "${value}" is not registered for ${ref}`,
    )
  }
  const db = ctx.platform.db.client
  await db
    .insert(optionsTable)
    .values({ key: `provider:${ref}`, value, autoload: true })
    .onConflictDoUpdate({ target: optionsTable.key, set: { value } })
  const now = nowIso()
  await db.insert(auditLog).values({
    id: ulid(),
    actorId: user.id,
    action: "provider.select",
    objectKind: "provider",
    objectId: ref,
    meta: { providerId: value },
    at: now,
    createdAt: now,
    updatedAt: now,
  })
  await invalidate(ctx, ["wa:options"])
  const binding = registry.bind(ctx.platform)
  return {
    ref,
    mode: contract.mode,
    failMode: contract.failMode,
    operations: Object.keys(contract.operations),
    providers,
    active: await binding.active(contract.id),
  }
}
