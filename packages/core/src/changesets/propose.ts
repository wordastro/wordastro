// Changeset Inbox write side: AI and users propose definition/provider changes.
import { changesets, definitions, nowIso, ulid } from "@wa/db"
import { asc, eq } from "drizzle-orm"
import { z } from "zod"
import { type DefinitionBody, definitionBodySchema } from "../definitions/schema.ts"
import { providerRegistryFor } from "../providers/registry.ts"
import { parseInput, requireCan, type ServiceContext, ServiceError } from "../services/context.ts"
import { providerSelectSchema } from "../services/providers.ts"
import { growOnlyDiff } from "./grow-only.ts"
import { proposeProviderRegister } from "./provider-register.ts"
import { type ChangesetView, view } from "./view.ts"

const SOURCES = ["user", "ai", "mcp"] as const
export type ChangesetSource = (typeof SOURCES)[number]

const contractRefSchema = z.object({ contract: z.string().min(1).max(100) }).strict()
const CONTRACT_REF = /^([a-z0-9_-]+)@(\d+)$/

interface ProposeInput {
  kind: string
  target?: string
  payload: unknown
  source: ChangesetSource
}

interface DefinitionDiff {
  pluginId: string
  version: number
  previousActive: number | null
  added: string[]
  hidden: string[]
}

interface ProviderDiff {
  contract: string
  providerId: string
}

/** Opens a pending changeset and its draft (definition kind) in the Inbox. */
export interface DefinitionDraftView {
  id: string
  pluginId: string
  version: number
  status: string
  source: string
  createdBy: string | null
  createdAt: string
  body: DefinitionBody
}

async function proposeDefinition(
  ctx: ServiceContext,
  input: ProposeInput,
): Promise<{ changeset: ChangesetView; definition: DefinitionDraftView }> {
  const user = requireCan(ctx, "settings:manage")
  const parsed = parseInput(definitionBodySchema, input.payload)
  const db = ctx.platform.db.client
  const existing = await db
    .select()
    .from(definitions)
    .where(eq(definitions.pluginId, parsed.id))
    .orderBy(asc(definitions.version))
  const nextVersion = Math.max(0, ...existing.map((row) => row.version)) + 1
  const activeRow = existing.find((row) => row.status === "active")
  const activeBody = activeRow ? definitionBodySchema.safeParse(activeRow.body) : null
  const { added, hidden } = growOnlyDiff(activeBody?.success ? activeBody.data : null, parsed)
  const body: DefinitionBody = { ...parsed, version: nextVersion }
  const now = nowIso()
  const definitionRow = {
    id: ulid(),
    pluginId: parsed.id,
    version: nextVersion,
    body,
    status: "draft",
    source: input.source,
    createdBy: user.id,
    createdAt: now,
  }
  await db.insert(definitions).values(definitionRow)
  const diff: DefinitionDiff = {
    pluginId: parsed.id,
    version: nextVersion,
    previousActive: activeRow?.version ?? null,
    added,
    hidden,
  }
  const changesetRow = {
    id: ulid(),
    kind: "definition",
    target: parsed.id,
    diff: diff as unknown as Record<string, unknown>,
    capabilities: null,
    allowedHosts: null,
    status: "pending",
    source: input.source,
    authorId: user.id,
    decidedBy: null,
    decidedAt: null,
    createdAt: now,
  }
  await db.insert(changesets).values(changesetRow)
  return {
    changeset: view(changesetRow),
    definition: { ...definitionRow, body },
  }
}

async function proposeProviderSelect(
  ctx: ServiceContext,
  input: ProposeInput,
): Promise<{ changeset: ChangesetView }> {
  const user = requireCan(ctx, "settings:manage")
  const payload = parseInput(
    z.object({ contract: z.string().min(1).max(100), providerId: z.string() }).strict(),
    input.payload,
  )
  const contract = parseInput(contractRefSchema, { contract: payload.contract }).contract
  const ref = CONTRACT_REF.exec(contract)
  const registry = providerRegistryFor(ctx.platform)
  await registry.ready()
  const definition = ref ? registry.contract(ref[1] ?? "") : undefined
  if (!ref || !definition || definition.version !== Number(ref[2])) {
    throw new ServiceError(404, "CONTRACT_VERSION_UNSUPPORTED", `Unsupported contract: ${contract}`)
  }
  const providerId = parseInput(providerSelectSchema, { providerId: payload.providerId }).providerId
  if (!registry.providerIds(contract).includes(providerId)) {
    await registry.refresh()
  }
  if (!registry.providerIds(contract).includes(providerId)) {
    throw new ServiceError(
      422,
      "PROVIDER_UNAVAILABLE",
      `Provider "${providerId}" is not registered for ${contract}`,
    )
  }
  const now = nowIso()
  const diff: ProviderDiff = { contract, providerId }
  const row = {
    id: ulid(),
    kind: "provider_select",
    target: contract,
    diff: diff as unknown as Record<string, unknown>,
    capabilities: null,
    allowedHosts: null,
    status: "pending",
    source: input.source,
    authorId: user.id,
    decidedBy: null,
    decidedAt: null,
    createdAt: now,
  }
  await ctx.platform.db.client.insert(changesets).values(row)
  return { changeset: view(row) }
}

export async function proposeChangeset(
  ctx: ServiceContext,
  input: ProposeInput,
): Promise<{ changeset: ChangesetView; definition?: DefinitionDraftView }> {
  const source = SOURCES.includes(input.source) ? input.source : "user"
  if (input.kind === "definition") return proposeDefinition(ctx, { ...input, source })
  if (input.kind === "provider_select") return proposeProviderSelect(ctx, { ...input, source })
  if (input.kind === "provider_register") {
    return proposeProviderRegister(ctx, input.payload, source)
  }
  throw new ServiceError(
    400,
    "CHANGESET_KIND_UNSUPPORTED",
    `Unsupported changeset kind: ${input.kind}`,
  )
}
