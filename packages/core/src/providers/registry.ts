import { options as optionsTable } from "@wa/db"
import type { MailMessage, Platform } from "@wa/platform"
import { eq } from "drizzle-orm"
import { emailContract } from "../contracts/email.ts"
import { CORE_CONTRACTS, type Providers } from "../contracts/index.ts"
import { type ContractDefinition, type ContractRef, ProviderError } from "../contracts/types.ts"

export const PROVIDER_CALL_LIMIT = 10
export const CORE_MAILER_ID = "core-mailer"

type OperationImpl = (input: unknown) => Promise<unknown>
export type ProviderImpl = Record<string, OperationImpl>

export interface ProviderLogger {
  warn(message: string): void
}

export interface ProviderRegistryOptions {
  platform?: Platform
  contracts?: readonly ContractDefinition[]
  log?: ProviderLogger
}

export interface ProviderRegistry {
  /** Registers an implementation for a contract reference such as `email@1`. */
  register(contractRef: string, providerId: string, impl: ProviderImpl): void
  /** Supported core contracts and their mode/failMode. */
  contracts(): readonly ContractDefinition[]
  contract(id: string): ContractDefinition | undefined
  /** Active provider id for a contract (option, else built-in default). */
  active(contractId: string): Promise<string | null>
  /** `ctx.providers` facade. */
  readonly providers: Providers
}

const REF = /^([a-z0-9_-]+)@(\d+)$/

function refOf(contract: ContractDefinition): ContractRef {
  return `${contract.id}@${contract.version}`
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

export function createProviderRegistry(options: ProviderRegistryOptions = {}): ProviderRegistry {
  const definitions = new Map<string, ContractDefinition>()
  for (const contract of options.contracts ?? CORE_CONTRACTS) {
    definitions.set(contract.id, contract)
  }
  const impls = new Map<string, Map<string, ProviderImpl>>()
  const defaults = new Map<string, string>()
  let calls = 0
  const log = options.log ?? console

  function resolveRef(contractRef: string): ContractDefinition {
    const match = REF.exec(contractRef)
    if (!match) {
      throw new ProviderError(
        "CONTRACT_VERSION_UNSUPPORTED",
        `Unsupported contract reference: ${contractRef}`,
      )
    }
    const id = match[1] ?? ""
    const version = Number(match[2])
    const contract = definitions.get(id)
    if (!contract) {
      throw new ProviderError("CONTRACT_VERSION_UNSUPPORTED", `Unknown contract: ${contractRef}`)
    }
    if (contract.version !== version) {
      throw new ProviderError("CONTRACT_VERSION_UNSUPPORTED", `Unsupported version: ${contractRef}`)
    }
    return contract
  }

  function put(contract: ContractDefinition, providerId: string, impl: ProviderImpl): void {
    for (const operation of Object.keys(contract.operations)) {
      if (typeof impl[operation] !== "function") {
        throw new Error(`Provider "${providerId}" is missing operation "${operation}"`)
      }
    }
    const ref = refOf(contract)
    const list = impls.get(ref) ?? new Map<string, ProviderImpl>()
    list.set(providerId, impl)
    impls.set(ref, list)
  }

  async function selected(contract: ContractDefinition): Promise<string | null> {
    const ref = refOf(contract)
    if (options.platform) {
      const db = options.platform.db.client
      for (const key of [`provider:${ref}`, `provider:${contract.id}`]) {
        const [row] = await db
          .select({ value: optionsTable.value })
          .from(optionsTable)
          .where(eq(optionsTable.key, key))
          .limit(1)
        const chosen = optionProvider(row?.value)
        if (chosen) return chosen
      }
    }
    return defaults.get(contract.id) ?? null
  }

  async function invoke(
    contract: ContractDefinition,
    operationName: string,
    input: unknown,
  ): Promise<unknown> {
    const operation = contract.operations[operationName]
    if (!operation) throw new Error(`Unknown operation: ${contract.id}.${operationName}`)
    const parsedInput = operation.input.safeParse(input)
    if (!parsedInput.success) throw parsedInput.error

    const providerId = await selected(contract)
    const impl = providerId ? impls.get(refOf(contract))?.get(providerId) : undefined
    if (!providerId || !impl) {
      if (contract.failMode === "open") {
        log.warn(`[providers] No provider for ${refOf(contract)}; skipping (failMode: open)`)
        return undefined
      }
      throw new ProviderError("PROVIDER_UNAVAILABLE", `No provider for ${refOf(contract)}`)
    }

    calls += 1
    if (calls > PROVIDER_CALL_LIMIT) {
      throw new ProviderError(
        "PROVIDER_CALL_LIMIT",
        `Provider call limit exceeded (${PROVIDER_CALL_LIMIT})`,
      )
    }

    let raw: unknown
    try {
      raw = await impl[operationName]?.(parsedInput.data)
    } catch (error) {
      if (error instanceof ProviderError) throw error
      if (contract.failMode === "open") {
        log.warn(`[providers] Provider "${providerId}" failed; skipping (failMode: open)`)
        return undefined
      }
      throw new ProviderError("PROVIDER_UNAVAILABLE", `Provider "${providerId}" failed`, {
        cause: error,
      })
    }

    const parsedOutput = operation.output.safeParse(raw)
    if (!parsedOutput.success) {
      throw new ProviderError(
        "PROVIDER_BAD_RESPONSE",
        `Provider "${providerId}" returned an invalid ${contract.id}.${operationName} response`,
        { cause: parsedOutput.error },
      )
    }
    return parsedOutput.data
  }

  const facade: Record<string, Record<string, OperationImpl>> = {}
  for (const contract of definitions.values()) {
    facade[contract.id] = Object.fromEntries(
      Object.keys(contract.operations).map((operation) => [
        operation,
        (input: unknown) => invoke(contract, operation, input),
      ]),
    )
  }

  const registry: ProviderRegistry = {
    register(contractRef, providerId, impl) {
      put(resolveRef(contractRef), providerId, impl)
    },
    contracts: () => [...definitions.values()],
    contract: (id) => definitions.get(id),
    async active(contractId) {
      const contract = definitions.get(contractId)
      return contract ? await selected(contract) : null
    },
    providers: facade as unknown as Providers,
  }

  if (options.platform) {
    const platform = options.platform
    put(emailContract, CORE_MAILER_ID, {
      send: (input) => platform.mailer.send(input as MailMessage),
    })
    defaults.set(emailContract.id, CORE_MAILER_ID)
  }

  return registry
}

/** Builds a per-request registry wired to the service context's platform. */
export function providerRegistryFor(platform: Platform | undefined): ProviderRegistry {
  return createProviderRegistry(platform ? { platform } : {})
}
