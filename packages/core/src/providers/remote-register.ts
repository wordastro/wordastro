// Registration and loading of remote HTTP providers (docs/10 provider.md §3.2, §7, §17):
// conformance-tested, persisted in `providers`, and loaded lazily into the registry.
import { nowIso, providers, ulid } from "@wa/db"
import type { Secrets, WaDatabaseClient } from "@wa/platform"
import { and, eq } from "drizzle-orm"
import { type ConformanceFailure, runConformance } from "../contracts/conformance.ts"
import { type ContractDefinition, ProviderError } from "../contracts/types.ts"
import { validateProvides } from "./provides.ts"
import type { ProviderRegistry } from "./registry.ts"
import { assertRemoteEndpoint, remoteImpl } from "./remote.ts"

export interface RegisterRemoteProviderOptions {
  pluginId: string
  ref: string
  endpoint: string
  secretRef: string
  fetch?: typeof fetch
  allowInsecureLocal?: boolean
}

async function callbackKeyOf(secrets: Secrets): Promise<string | undefined> {
  try {
    return await secrets.activeEncryptionKey()
  } catch {
    return undefined
  }
}

/** Conformance-tests and persists a remote provider, then registers it (all-or-nothing). */
export async function registerRemoteProvider(
  registry: ProviderRegistry,
  db: WaDatabaseClient,
  secrets: Secrets,
  options: RegisterRemoteProviderOptions,
): Promise<void> {
  assertRemoteEndpoint(options.endpoint, { allowInsecureLocal: options.allowInsecureLocal })
  const endpoint = options.endpoint.trim()
  const secret = await secrets.get(options.secretRef)
  if (!secret) {
    throw new ProviderError("PROVIDER_UNAVAILABLE", `Missing provider secret: ${options.secretRef}`)
  }
  const resolved = validateProvides(registry, [options.ref])[0]
  if (!resolved) {
    throw new ProviderError("CONTRACT_VERSION_UNSUPPORTED", `Unknown contract: ${options.ref}`)
  }
  const callbackKey = await callbackKeyOf(secrets)
  const impl = remoteImpl(resolved.contract, {
    endpoint,
    secret,
    fetch: options.fetch,
    allowInsecureLocal: options.allowInsecureLocal,
    callbackKey,
    providerId: options.pluginId,
  })
  const conformanceImpl: Record<string, (input: unknown) => Promise<unknown>> = {}
  for (const [operationName, operation] of Object.entries(impl)) {
    conformanceImpl[operationName] = (input) => operation(input, { conformance: true })
  }
  const result = await runConformance(resolved.contract, conformanceImpl)
  const failures: ConformanceFailure[] = [...result.failures]
  if (failures.length > 0) {
    throw new ProviderError(
      "CONTRACT_CONFORMANCE_FAILED",
      `Conformance failed: ${failures
        .map((failure) => `${resolved.ref}: ${failure.case}: ${failure.message}`)
        .join("; ")}`,
    )
  }
  const now = nowIso()
  const conformanceResult = { ok: true, failures: [] }
  await db
    .insert(providers)
    .values({
      id: ulid(),
      pluginId: options.pluginId,
      contract: resolved.contract.id,
      major: resolved.contract.version,
      kind: "remote",
      endpoint,
      secretRef: options.secretRef,
      status: "active",
      conformanceAt: now,
      conformanceResult,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [providers.pluginId, providers.contract, providers.major],
      set: {
        kind: "remote",
        endpoint,
        secretRef: options.secretRef,
        status: "active",
        conformanceAt: now,
        conformanceResult,
        updatedAt: now,
      },
    })
  registry.register(resolved.ref, options.pluginId, impl)
}

/** Registers active remote rows that are not yet present in the registry. */
export async function loadRemoteProviders(
  registry: ProviderRegistry,
  db: WaDatabaseClient,
  secrets: Secrets,
  options: { fetch?: typeof fetch; allowInsecureLocal?: boolean } = {},
): Promise<void> {
  const callbackKey = await callbackKeyOf(secrets)
  const rows = await db
    .select({
      pluginId: providers.pluginId,
      contract: providers.contract,
      major: providers.major,
      endpoint: providers.endpoint,
      secretRef: providers.secretRef,
    })
    .from(providers)
    .where(and(eq(providers.kind, "remote"), eq(providers.status, "active")))
  if (!Array.isArray(rows)) return
  for (const row of rows) {
    const ref = `${row.contract}@${row.major}`
    let contract: ContractDefinition | undefined
    try {
      contract = validateProvides(registry, [ref])[0]?.contract
    } catch {
      continue
    }
    if (!contract) continue
    if (registry.providerIds(ref).includes(row.pluginId)) continue
    if (!row.endpoint || !row.secretRef) continue
    let secret: string | undefined
    try {
      secret = await secrets.get(row.secretRef)
    } catch {
      continue
    }
    if (!secret) continue
    try {
      const impl = remoteImpl(contract, {
        endpoint: row.endpoint,
        secret,
        fetch: options.fetch,
        allowInsecureLocal: options.allowInsecureLocal,
        callbackKey,
        providerId: row.pluginId,
      })
      registry.register(ref, row.pluginId, impl)
    } catch {}
  }
}
