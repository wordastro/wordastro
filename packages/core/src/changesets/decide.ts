// Changeset Inbox decide side: merge, reject, revert, AI guard and audit writes.
import { auditLog, changesets, definitions, nowIso, ulid } from "@wa/db"
import { and, eq } from "drizzle-orm"
import { activateDefinition } from "../definitions/service.ts"
import { notFound, requireCan, type ServiceContext, ServiceError } from "../services/context.ts"
import { selectProvider } from "../services/providers.ts"
import { mergeProviderRegister, revertProviderRegister } from "./provider-register.ts"
import { type ChangesetRow, type ChangesetView, textField, view } from "./view.ts"

const SUPPORTED_KINDS = new Set(["definition", "provider_select", "provider_register"])

function requireHuman(ctx: ServiceContext, action: string): { id: string } {
  const user = requireCan(ctx, "settings:manage")
  if (ctx.ai || ctx.origin?.source === "mcp") {
    throw new ServiceError(403, "FORBIDDEN", `AI cannot ${action} changesets`)
  }
  return user
}

async function loadChangeset(ctx: ServiceContext, id: string): Promise<ChangesetRow> {
  const [row] = await ctx.platform.db.client.select().from(changesets).where(eq(changesets.id, id))
  if (!row) throw notFound("Changeset")
  return row
}

async function writeAudit(
  ctx: ServiceContext,
  actorId: string,
  action: string,
  row: ChangesetRow,
): Promise<void> {
  const now = nowIso()
  await ctx.platform.db.client.insert(auditLog).values({
    id: ulid(),
    actorId,
    action,
    objectKind: "changeset",
    objectId: row.id,
    meta: { kind: row.kind, target: row.target, source: row.source },
    at: now,
    createdAt: now,
    updatedAt: now,
  })
}

const UNSAFE_ROW_KEYS = new Set(["__proto__", "constructor", "prototype"])

function diffOf(row: ChangesetRow): Record<string, unknown> {
  const value = row.diff
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(([key]) => !UNSAFE_ROW_KEYS.has(key)),
  )
}

/** Merges a pending changeset: activates the draft or selects the provider, with audit. */
export async function mergeChangeset(ctx: ServiceContext, id: string): Promise<ChangesetView> {
  const user = requireHuman(ctx, "merge")
  const row = await loadChangeset(ctx, id)
  if (!SUPPORTED_KINDS.has(row.kind)) {
    throw new ServiceError(
      400,
      "CHANGESET_KIND_UNSUPPORTED",
      `Unsupported changeset kind: ${row.kind}`,
    )
  }
  if (row.status !== "pending") {
    throw new ServiceError(409, "CHANGESET_NOT_PENDING", "Changeset is not pending")
  }
  const diff = diffOf(row)
  const now = nowIso()
  if (row.kind === "definition") {
    const pluginId = textField(diff.pluginId)
    const version = typeof diff.version === "number" ? diff.version : null
    if (!pluginId || version === null) {
      throw new ServiceError(422, "VALIDATION_ERROR", "Changeset is missing definition target")
    }
    await activateDefinition(ctx, pluginId, version)
  } else if (row.kind === "provider_register") {
    await mergeProviderRegister(ctx, diff)
  } else {
    const contract = textField(diff.contract) ?? row.target
    const providerId = textField(diff.providerId)
    if (!providerId) {
      throw new ServiceError(422, "VALIDATION_ERROR", "Changeset is missing provider target")
    }
    await selectProvider(ctx, contract, providerId)
  }
  await ctx.platform.db.client
    .update(changesets)
    .set({ status: "merged", decidedBy: user.id, decidedAt: now })
    .where(and(eq(changesets.id, id), eq(changesets.status, "pending")))
  await writeAudit(ctx, user.id, "changeset.merge", row)
  return view({ ...row, status: "merged", decidedBy: user.id, decidedAt: now })
}

/** Rejects a pending changeset and archives its draft version. */
export async function rejectChangeset(ctx: ServiceContext, id: string): Promise<ChangesetView> {
  const user = requireHuman(ctx, "reject")
  const row = await loadChangeset(ctx, id)
  if (row.status !== "pending") {
    throw new ServiceError(409, "CHANGESET_NOT_PENDING", "Changeset is not pending")
  }
  const now = nowIso()
  const db = ctx.platform.db.client
  if (row.kind === "definition") {
    const diff = diffOf(row)
    const pluginId = textField(diff.pluginId)
    const version = typeof diff.version === "number" ? diff.version : null
    if (pluginId && version !== null) {
      await db
        .update(definitions)
        .set({ status: "archived" })
        .where(
          and(
            eq(definitions.pluginId, pluginId),
            eq(definitions.version, version),
            eq(definitions.status, "draft"),
          ),
        )
    }
  }
  await db
    .update(changesets)
    .set({ status: "rejected", decidedBy: user.id, decidedAt: now })
    .where(and(eq(changesets.id, id), eq(changesets.status, "pending")))
  await writeAudit(ctx, user.id, "changeset.reject", row)
  return view({ ...row, status: "rejected", decidedBy: user.id, decidedAt: now })
}

/** Reverts a merged definition changeset: reactivates the previous version or deactivates. */
export async function revertChangeset(ctx: ServiceContext, id: string): Promise<ChangesetView> {
  const user = requireHuman(ctx, "revert")
  const row = await loadChangeset(ctx, id)
  if (!SUPPORTED_KINDS.has(row.kind)) {
    throw new ServiceError(
      400,
      "CHANGESET_KIND_UNSUPPORTED",
      `Unsupported changeset kind: ${row.kind}`,
    )
  }
  if (row.status !== "merged") {
    throw new ServiceError(409, "CHANGESET_NOT_PENDING", "Changeset is not merged")
  }
  const diff = diffOf(row)
  const db = ctx.platform.db.client
  if (row.kind === "provider_register") {
    await revertProviderRegister(ctx, diff)
  } else if (row.kind === "definition") {
    const pluginId = textField(diff.pluginId)
    if (!pluginId) {
      throw new ServiceError(422, "VALIDATION_ERROR", "Changeset is missing definition target")
    }
    const previousActive = typeof diff.previousActive === "number" ? diff.previousActive : null
    if (previousActive !== null) {
      await activateDefinition(ctx, pluginId, previousActive)
    } else {
      await db
        .update(definitions)
        .set({ status: "archived" })
        .where(and(eq(definitions.pluginId, pluginId), eq(definitions.status, "active")))
    }
  } else {
    throw new ServiceError(400, "CHANGESET_KIND_UNSUPPORTED", `Cannot revert kind: ${row.kind}`)
  }
  const now = nowIso()
  await db
    .update(changesets)
    .set({ status: "reverted", decidedBy: user.id, decidedAt: now })
    .where(and(eq(changesets.id, id), eq(changesets.status, "merged")))
  await writeAudit(ctx, user.id, "changeset.revert", row)
  return view({ ...row, status: "reverted", decidedBy: user.id, decidedAt: now })
}
