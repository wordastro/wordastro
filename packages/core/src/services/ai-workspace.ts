// Agent workspace: shared form/auth block extraction, selected page context for the system
// prompt, and the listing of definitions and form/auth pages offered to the AI builder.
import { actionAccess, type DefinitionAction } from "../definitions/schema.ts"
import {
  type DefinitionPluginView,
  type DefinitionVersionView,
  listDefinitions,
} from "../definitions/service.ts"
import { requireCan, type ServiceContext } from "./context.ts"
import { listEntries } from "./entries.ts"
import type { EntryView } from "./entry-access.ts"

export interface EntryBlockSummary {
  forms: string[]
  auth: boolean
}

interface BlockAccumulator {
  forms: Set<string>
  auth: boolean
}

function collectBlocks(blocks: unknown, summary: BlockAccumulator): void {
  if (!Array.isArray(blocks)) return
  for (const raw of blocks) {
    if (!raw || typeof raw !== "object") continue
    const node = raw as { _type?: unknown; attrs?: unknown; children?: unknown; slots?: unknown }
    if (node._type === "core/auth") summary.auth = true
    if (node._type === "core/form" && node.attrs && typeof node.attrs === "object") {
      const definition = (node.attrs as Record<string, unknown>).definition
      if (typeof definition === "string" && definition) summary.forms.add(definition)
    }
    if (node.children) collectBlocks(node.children, summary)
    if (node.slots && typeof node.slots === "object") {
      for (const slot of Object.values(node.slots as Record<string, unknown>)) {
        collectBlocks(slot, summary)
      }
    }
  }
}

function scanMarkdown(content: string): EntryBlockSummary {
  const forms = new Set<string>()
  let auth = false
  for (const match of content.matchAll(/:::wa\{([^}]*)\}/g)) {
    const attrs: Record<string, string> = {}
    for (const pair of (match[1] ?? "").matchAll(/([a-zA-Z0-9_-]+)\s*=\s*["']([^"']*)["']/g)) {
      attrs[pair[1] ?? ""] = pair[2] ?? ""
    }
    if (attrs.type === "core/auth") auth = true
    if (attrs.type === "core/form" && attrs.definition) forms.add(attrs.definition)
  }
  return { forms: [...forms], auth }
}

/** Finds `core/form` definitions and `core/auth` blocks in markdown or blocks content. */
export function entryBlockSummary(entry: Pick<EntryView, "content">): EntryBlockSummary {
  if (typeof entry.content === "string") return scanMarkdown(entry.content)
  const summary: BlockAccumulator = { forms: new Set(), auth: false }
  collectBlocks(entry.content, summary)
  return { forms: [...summary.forms], auth: summary.auth }
}

const MAX_PAGE_CONTEXT_CHARS = 4000
const MAX_DEFINITION_CONTEXT_CHARS = 6000

/** Latest active or draft version per plugin id. */
export function latestPluginDefinitions(
  plugins: DefinitionPluginView[],
): Map<string, DefinitionVersionView> {
  const latest = new Map<string, DefinitionVersionView>()
  for (const plugin of plugins) {
    const versions = plugin.versions.filter(
      (version) => version.status === "active" || version.status === "draft",
    )
    const current = versions.at(-1)
    if (current) latest.set(plugin.pluginId, current)
  }
  return latest
}

/** Selected-page context appended to the agent system prompt, including form definitions. */
export async function pagePromptContext(ctx: ServiceContext, entry: EntryView): Promise<string> {
  const summary = entryBlockSummary(entry)
  const raw =
    typeof entry.content === "string" ? entry.content : JSON.stringify(entry.content ?? "")
  const lines = [
    "The user selected this page; edit it with content.update (id given) and change its form with definitions.draft using the same definition id and version+1.",
    "Selected page:",
    `id: ${entry.id}`,
    `title: ${entry.title ?? ""}`,
    `slug: ${entry.slug}`,
    `status: ${entry.status}`,
    `contentFormat: ${entry.contentFormat}`,
    `form definitions: ${summary.forms.join(", ") || "none"}`,
    "Content:",
    raw.slice(0, MAX_PAGE_CONTEXT_CHARS),
  ]
  if (summary.forms.length > 0) {
    const latest = latestPluginDefinitions(await listDefinitions(ctx))
    lines.push(
      "To change a form, call definitions.draft with the full current definition below, version set to next version, and only the requested changes.",
    )
    let remaining = MAX_DEFINITION_CONTEXT_CHARS
    for (const id of summary.forms) {
      const definition = latest.get(id)
      if (!definition) {
        lines.push(`Form definition ${id}: not found`)
        continue
      }
      lines.push(`Form definition ${id}:`, `next version: ${definition.version + 1}`)
      if (remaining <= 0) continue
      const json = JSON.stringify(definition.body)
      const chunk = json.slice(0, remaining)
      remaining -= chunk.length
      lines.push(chunk)
    }
  }
  return lines.join("\n")
}

export interface AgentWorkspaceDefinition {
  id: string
  name: string
  version: number
  status: string
  access: string
}

export interface AgentWorkspacePage {
  id: string
  title: string
  slug: string
  status: string
  forms: string[]
  auth: boolean
}

export interface AgentWorkspace {
  definitions: AgentWorkspaceDefinition[]
  pages: AgentWorkspacePage[]
}

function definitionAccess(body: unknown): string {
  if (!body || typeof body !== "object") return "admin"
  const actions = (body as { actions?: unknown }).actions
  if (!actions || typeof actions !== "object") return "admin"
  const accesses = Object.values(actions as Record<string, unknown>).map((action) =>
    actionAccess(action as DefinitionAction),
  )
  if (accesses.includes("member")) return "member"
  if (accesses.includes("public")) return "public"
  return "admin"
}

/** Latest active or draft definition per plugin plus pages that use a form or auth block. */
export async function agentWorkspace(ctx: ServiceContext): Promise<AgentWorkspace> {
  requireCan(ctx, "ai:build")
  const plugins = await listDefinitions(ctx)
  const definitions: AgentWorkspaceDefinition[] = []
  const latestById = latestPluginDefinitions(plugins)
  for (const plugin of plugins) {
    const latest = latestById.get(plugin.pluginId)
    if (!latest) continue
    definitions.push({
      id: plugin.pluginId,
      name: typeof latest.body.name === "string" ? latest.body.name : plugin.pluginId,
      version: latest.version,
      status: latest.status,
      access: definitionAccess(latest.body),
    })
  }
  const { items } = await listEntries(ctx, { collection: "pages", limit: 50 })
  const pages: AgentWorkspacePage[] = []
  for (const entry of items) {
    const summary = entryBlockSummary(entry)
    if (summary.forms.length === 0 && !summary.auth) continue
    pages.push({
      id: entry.id,
      title: entry.title ?? "",
      slug: entry.slug,
      status: entry.status,
      forms: summary.forms,
      auth: summary.auth,
    })
  }
  return { definitions, pages }
}
