// Provider flows that need attention: newest-first read view for the admin Inbox.
import { providerFlows } from "@wa/db"
import { desc, eq } from "drizzle-orm"
import { requireCan, type ServiceContext } from "../services/context.ts"

export interface AttentionFlowView {
  id: string
  flow: string
  triggerEvent: string
  step: number
  status: string
  data: Record<string, unknown> | null
  createdAt: string
  updatedAt: string
}

const LIMIT = 50

/** Flows with status `needs_attention`; admin only, at most 50, newest first. */
export async function listAttentionFlows(ctx: ServiceContext): Promise<AttentionFlowView[]> {
  requireCan(ctx, "settings:manage")
  return await ctx.platform.db.client
    .select()
    .from(providerFlows)
    .where(eq(providerFlows.status, "needs_attention"))
    .orderBy(desc(providerFlows.createdAt), desc(providerFlows.id))
    .limit(LIMIT)
}
