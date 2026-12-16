// Changeset handling for remote provider registration (docs/10 provider.md §3.2, §11, §17).
import { changesets, nowIso, options as optionsTable, providers, ulid } from "@wa/db"
import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { ProviderError } from "../contracts/types.ts"
import { CORE_LOG_MAILER_ID } from "../providers/log-mailer.ts"
import { CORE_MAILER_ID, providerRegistryFor } from "../providers/registry.ts"
import { assertRemoteEndpoint } from "../providers/remote.ts"
import { registerRemoteProvider } from "../providers/remote-register.ts"
import {
  invalidate,
  parseInput,
  requireCan,
  type ServiceContext,
  ServiceError,
} from "../services/context.ts"
import { type ChangesetView, view } from "./view.ts"

const SLUG = /^[a-z][a-z0-9-]*$/
const CONTRACT_REF = /^([a-z][a-z0-9-]*)@([1-9][0-9]*)$/
const SECRET_REF = /^[A-Z][A-Z0-9_]{2,63}$/

export const providerRegisterPayloadSchema = z
  .object({
    pluginId: z.string().min(1).max(100).regex(SLUG, "Use a lowercase slug"),
    contract: z.string().min(1).max(100).regex(CONTRACT_REF, "Invalid contract reference"),
    endpoint: z.string().trim().min(1).max(2048),
    secretRef: z.string().regex(SECRET_REF, "Invalid secret reference"),
  })
  .strict()

export type ProviderRegisterPayload = z.infer<typeof providerRegisterPayloadSchema>

function optionProvider(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) return value
  if (value && typeof value === "object") {
    const record = value as { providerId?: unknown; id?: unknown }
    if (typeof record.providerId === "string") return record.providerId
    if (typeof record.id === "string") return record.id
  }
  return null
}

/** Proposes a remote provider registration; secrets are verified but never stored or returned. */
export async function proposeProviderRegister(
  ctx: ServiceContext,
  payload: unknown,
  source: string,
): Promise<{ changeset: ChangesetView }> {
  const user = requireCan(ctx, "settings:manage")
  const parsed = parseInput(providerRegisterPayloadSchema, payload)
  if (
    parsed.pluginId === CORE_MAILER_ID ||
    parsed.pluginId === CORE_LOG_MAILER_ID ||
    parsed.pluginId.startsWith("core-")
  ) {
    throw new ServiceError(422, "VALIDATION_ERROR", "Provider id is reserved")
  }
  const registry = providerRegistryFor(ctx.platform)
  const match = CONTRACT_REF.exec(parsed.contract)
  const contract = match ? registry.contract(match[1] ?? "") : undefined
  if (!match || !contract || contract.version !== Number(match[2])) {
    throw new ServiceError(
      422,
      "CONTRACT_VERSION_UNSUPPORTED",
      `Unsupported contract: ${parsed.contract}`,
    )
  }
  try {
    assertRemoteEndpoint(parsed.endpoint)
  } catch (error) {
    if (error instanceof ProviderError) {
      throw new ServiceError(422, error.code, error.message)
    }
    throw error
  }
  let secret: string | undefined
  try {
    secret = await ctx.platform.secrets.get(parsed.secretRef)
  } catch {
    secret = undefined
  }
  if (!secret) {
    throw new ServiceError(
      422,
      "PROVIDER_UNAVAILABLE",
      `Missing provider secret: ${parsed.secretRef}`,
    )
  }
  const now = nowIso()
  const diff: ProviderRegisterPayload = parsed
  const row = {
    id: ulid(),
    kind: "provider_register",
    target: `${parsed.pluginId}:${parsed.contract}`,
    diff: diff as unknown as Record<string, unknown>,
    capabilities: null,
    allowedHosts: null,
    status: "pending",
    source,
    authorId: user.id,
    decidedBy: null,
    decidedAt: null,
    createdAt: now,
  }
  await ctx.platform.db.client.insert(changesets).values(row)
  return { changeset: view(row) }
}

/** Conformance-tests and registers a remote provider from a merged changeset. */
export async function mergeProviderRegister(
  ctx: ServiceContext,
  diff: Record<string, unknown>,
): Promise<void> {
  const payload = parseInput(providerRegisterPayloadSchema, diff)
  await registerRemoteProvider(
    providerRegistryFor(ctx.platform),
    ctx.platform.db.client,
    ctx.platform.secrets,
    {
      pluginId: payload.pluginId,
      ref: payload.contract,
      endpoint: payload.endpoint,
      secretRef: payload.secretRef,
    },
  )
}

/** Disables a merged remote provider and falls back to the built-in selection when active. */
export async function revertProviderRegister(
  ctx: ServiceContext,
  diff: Record<string, unknown>,
): Promise<void> {
  const payload = parseInput(providerRegisterPayloadSchema, diff)
  const match = CONTRACT_REF.exec(payload.contract)
  if (!match) {
    throw new ServiceError(422, "VALIDATION_ERROR", "Invalid contract reference")
  }
  const contractId = match[1] ?? ""
  const major = Number(match[2])
  const db = ctx.platform.db.client
  const now = nowIso()
  await db
    .update(providers)
    .set({ status: "disabled", updatedAt: now })
    .where(
      and(
        eq(providers.pluginId, payload.pluginId),
        eq(providers.contract, contractId),
        eq(providers.major, major),
      ),
    )
  const registry = providerRegistryFor(ctx.platform)
  registry.unregister(payload.contract, payload.pluginId)
  const key = `provider:${payload.contract}`
  const [option] = await db
    .select({ value: optionsTable.value })
    .from(optionsTable)
    .where(eq(optionsTable.key, key))
    .limit(1)
  if (option && optionProvider(option.value) === payload.pluginId) {
    const fallback = await registry.bind().active(contractId)
    if (fallback) {
      await db
        .insert(optionsTable)
        .values({ key, value: fallback, autoload: true })
        .onConflictDoUpdate({ target: optionsTable.key, set: { value: fallback } })
    } else {
      await db.delete(optionsTable).where(eq(optionsTable.key, key))
    }
  }
  await invalidate(ctx, ["wa:options"])
}
