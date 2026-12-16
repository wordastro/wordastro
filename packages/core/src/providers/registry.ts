import { options as optionsTable } from "@wa/db"
import type { MailMessage, Platform } from "@wa/platform"
import { eq } from "drizzle-orm"
import { emailContract } from "../contracts/email.ts"
import { CORE_CONTRACTS, type Providers } from "../contracts/index.ts"
import { type ContractDefinition, type ContractRef, ProviderError } from "../contracts/types.ts"
import { CORE_LOG_MAILER_ID, createLogMailer } from "./log-mailer.ts"
import type { RemoteCallOptions } from "./remote.ts"
import { loadRemoteProviders } from "./remote-register.ts"

export const PROVIDER_CALL_LIMIT = 10
export const CORE_MAILER_ID = "core-mailer"

type OperationImpl = (input: unknown, options?: RemoteCallOptions) => Promise<unknown>
export type ProviderImpl = Record<string, OperationImpl>

export interface ProviderLogger {
  warn(message: string): void
}

export interface ProviderRegistryOptions {
  contracts?: readonly ContractDefinition[]
  log?: ProviderLogger
  /** Runs once lazily at bind time (remote provider rows loaded from the database). */
  prepare?: (registry: ProviderRegistry) => Promise<void>
}

/** One request's view of the registry: its own call counter and selection cache. */
export interface ProviderBinding {
  /** `ctx.providers` facade. */
  readonly providers: Providers
  /** Active provider id for a contract id (option, else built-in default). */
  active(contractId: string): Promise<string | null>
}

export interface ProviderRegistry {
  /** Registers an implementation for a contract reference such as `email@1`. */
  register(contractRef: string, providerId: string, impl: ProviderImpl): void
  /** Removes a previously registered implementation for a contract reference. */
  unregister(contractRef: string, providerId: string): void
  /** Supported core contracts and their mode/failMode. */
  contracts(): readonly ContractDefinition[]
  contract(id: string): ContractDefinition | undefined
  /** Provider ids registered for a contract reference, including the built-in default. */
  providerIds(contractRef: string): string[]
  /** Resolves once the lazy prepare hook (remote provider rows) has run. */
  ready(): Promise<void>
  /** Re-runs the prepare hook to pick up remote providers merged by another isolate. */
  refresh(): Promise<void>
  /** Binds the registry to one request; each bind has its own counter and selection cache. */
  bind(platform?: Platform): ProviderBinding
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
  const log = options.log ?? console
  const canRefresh = Boolean(options.prepare)
  let prepared: Promise<void> | null = null

  function runPrepare(): Promise<void> {
    const prepare = options.prepare
    if (!prepare) return Promise.resolve()
    return Promise.resolve()
      .then(() => prepare(registry))
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error)
        log.warn(`[providers] prepare failed: ${message}`)
      })
  }

  function ensurePrepared(): Promise<void> {
    if (!options.prepare) return Promise.resolve()
    if (!prepared) prepared = runPrepare()
    return prepared
  }

  async function refresh(): Promise<void> {
    if (!options.prepare) return
    const next = (prepared ?? Promise.resolve()).then(() => runPrepare())
    prepared = next
    await next
  }

  for (const contract of definitions.values()) {
    if (contract.id === emailContract.id && contract.version === emailContract.version) {
      defaults.set(emailContract.id, CORE_MAILER_ID)
    }
  }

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

  function builtinImpl(
    contract: ContractDefinition,
    providerId: string,
    platform?: Platform,
  ): ProviderImpl | undefined {
    if (!platform) return undefined
    if (contract.id !== emailContract.id || contract.version !== emailContract.version) {
      return undefined
    }
    if (providerId === CORE_MAILER_ID) {
      return { send: (input: unknown) => platform.mailer.send(input as MailMessage) }
    }
    if (providerId === CORE_LOG_MAILER_ID) return createLogMailer(platform)
    return undefined
  }

  const registry: ProviderRegistry = {
    register(contractRef, providerId, impl) {
      put(resolveRef(contractRef), providerId, impl)
    },
    unregister(contractRef, providerId) {
      const contract = resolveRef(contractRef)
      const ref = refOf(contract)
      const list = impls.get(ref)
      if (!list) return
      list.delete(providerId)
      if (list.size === 0) impls.delete(ref)
    },
    contracts: () => [...definitions.values()],
    contract: (id) => definitions.get(id),
    ready: () => ensurePrepared(),
    refresh,
    providerIds(contractRef) {
      const contract = resolveRef(contractRef)
      const ids = new Set(impls.get(refOf(contract))?.keys() ?? [])
      if (contract.id === emailContract.id && contract.version === emailContract.version) {
        ids.add(CORE_MAILER_ID)
        ids.add(CORE_LOG_MAILER_ID)
      }
      return [...ids]
    },
    bind(platform?: Platform): ProviderBinding {
      let calls = 0
      const selections = new Map<string, Promise<string | null>>()
      if (options.prepare) void ensurePrepared()

      function readSelection(contract: ContractDefinition): Promise<string | null> {
        const ref = refOf(contract)
        const cached = selections.get(ref)
        if (cached) return cached
        const pending = (async () => {
          await ensurePrepared()
          if (platform) {
            const [row] = await platform.db.client
              .select({ value: optionsTable.value })
              .from(optionsTable)
              .where(eq(optionsTable.key, `provider:${ref}`))
              .limit(1)
            const chosen = optionProvider(row?.value)
            if (chosen) return chosen
          }
          return defaults.get(contract.id) ?? null
        })()
        selections.set(ref, pending)
        return pending
      }

      async function invoke(
        contract: ContractDefinition,
        operationName: string,
        input: unknown,
        options?: RemoteCallOptions,
      ): Promise<unknown> {
        const operation = contract.operations[operationName]
        if (!operation) throw new Error(`Unknown operation: ${contract.id}.${operationName}`)
        const parsedInput = operation.input.safeParse(input)
        if (!parsedInput.success) throw parsedInput.error

        const providerId = await readSelection(contract)
        let impl =
          (providerId
            ? (impls.get(refOf(contract))?.get(providerId) ??
              builtinImpl(contract, providerId, platform))
            : undefined) ?? undefined
        if (providerId && !impl && canRefresh) {
          await refresh()
          impl =
            impls.get(refOf(contract))?.get(providerId) ??
            builtinImpl(contract, providerId, platform) ??
            undefined
        }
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
          raw = await impl[operationName]?.(parsedInput.data, options)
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
            (input: unknown, options?: RemoteCallOptions) =>
              invoke(contract, operation, input, options),
          ]),
        )
      }

      return {
        providers: facade as unknown as Providers,
        async active(contractId) {
          const contract = definitions.get(contractId)
          return contract ? await readSelection(contract) : null
        },
      }
    },
  }

  return registry
}

const appRegistries = new WeakMap<object, ProviderRegistry>()

/** The application-level registry for one platform instance (built once per process/isolate). */
export function providerRegistryFor(platform: Platform): ProviderRegistry {
  let registry = appRegistries.get(platform)
  if (!registry) {
    registry = createProviderRegistry({
      prepare: (current) =>
        platform.secrets
          ? loadRemoteProviders(current, platform.db.client, platform.secrets)
          : Promise.resolve(),
    })
    appRegistries.set(platform, registry)
  }
  return registry
}
