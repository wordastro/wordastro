// Appearance → Editor (docs/20, docs/09 §2.4): the home design screen, its canvas route and the
// site's home rendering. Save posts the block tree with the screen form, like the entry editor.
import type { BlockNode } from "@wa/blocks"
import {
  can,
  checkDesign,
  DESIGN_CAPABILITY,
  getDesignAutosave,
  getSiteDesign,
  HOME_DESIGN_PATTERN,
  listDesignRevisions,
  listMedia,
  listPatterns,
  loadActiveComponents,
  publishedDesign,
  ServiceError,
  type SiteDesign,
  saveSiteDesign,
} from "@wa/core"
import { msg } from "@wa/i18n"
import type { AstroGlobal } from "astro"
import { type AdminContext, requireAdmin } from "./admin"
import { deployedComponents } from "./deployed-components"
import { entryStylesheet, type PublishedEntryLoader } from "./style"
import { getWa } from "./wa"

export const SITE_EDITOR = "/wa-admin/appearance/editor"
export const DESIGN_CANVAS = `${SITE_EDITOR}/canvas`
/** Delta stylesheet name of the home design (`/wa-css/home-design.<hash>.css`). */
export const DESIGN_STYLESHEET_ID = "home-design"

export interface Notice {
  kind: "success" | "error"
  message: string
}

/** A library image the canvas Replace menu offers. */
export interface CanvasImage {
  id: string
  url: string
  alt: string
  title: string
  width?: number | null
  height?: number | null
}

const DONE: Record<string, string> = {
  saved: msg("Design saved."),
  published: msg("Site published."),
  restored: msg("Revision restored."),
}

/** The home design's delta stylesheet URL, or null when its blocks use no free classes. */
export async function designStylesheet(blocks: readonly BlockNode[]): Promise<string | null> {
  const { platform } = await getWa()
  return entryStylesheet(
    DESIGN_STYLESHEET_ID,
    blocks,
    platform.features.cache ? platform.cache : null,
  )
}

/** The published home design for the site's front page; null keeps the posts list alone. */
export async function siteHomeDesign(): Promise<BlockNode[] | null> {
  const { platform } = await getWa()
  return publishedDesign(platform.db)
}

/** `/wa-css` loader: the home design compiles like a published entry. */
export function withDesignStylesheet(load: PublishedEntryLoader): PublishedEntryLoader {
  return async (id) => {
    if (id !== DESIGN_STYLESHEET_ID) return load(id)
    const blocks = await siteHomeDesign()
    return blocks ? ({ data: { content: blocks, contentFormat: "blocks" } } as never) : null
  }
}

const images = async (admin: AdminContext): Promise<CanvasImage[]> =>
  ((await listMedia(admin.ctx, { type: "images" }).catch(() => null))?.items ?? []).map((item) => ({
    id: item.id,
    url: item.url,
    alt: item.alt ?? "",
    title: item.title || item.filename,
    width: item.width,
    height: item.height,
  }))

const parse = (value: FormDataEntryValue | null): unknown => {
  try {
    return JSON.parse(String(value ?? ""))
  } catch {
    return null
  }
}

export interface EditorComponent {
  name: string
  label: string
  description: string | null
  group?: string
  version: number
  hash: string
  props: {
    name: string
    type: string
    required: boolean
    default?: unknown
    options?: string[]
    label?: string
    overridable?: boolean
  }[]
  slots: string[]
  source: "template" | "compiled"
  hasSource?: boolean
  overriddenBy?: string | null
}

export interface SiteEditorScreen {
  admin: AdminContext
  design: SiteDesign
  notice: Notice | null
  /** Publish launches the site, which changes a setting. */
  canLaunch: boolean
  /** Library images for the left panel's Media tab. */
  images: CanvasImage[]
  /** Template components for the Components tab and the block registry. */
  components: EditorComponent[]
  /** Stored section patterns for the Patterns tab. */
  patterns: {
    id: string
    slug: string
    title: string
    description: string | null
    synced: boolean
    content: BlockNode[]
  }[]
  /** Unsaved autosave draft left by the editor, if any. */
  draft: { content: BlockNode[]; savedAt: string } | null
  /** Home design revision snapshots, newest first. */
  revisions: {
    id: string
    kind: string
    summary: string
    authorName: string | null
    createdAt: string
  }[]
}

async function patternCatalog(admin: AdminContext) {
  const rows = await listPatterns(admin.ctx).catch(() => [])
  return rows.map((pattern) => ({
    id: pattern.id,
    slug: pattern.slug,
    title: pattern.title,
    description: pattern.description,
    synced: pattern.synced,
    content: pattern.content,
  }))
}

export async function editorComponents(admin: AdminContext): Promise<EditorComponent[]> {
  const rows = await loadActiveComponents(admin.ctx.platform.db.client).catch(() => [])
  const deployed = new Map(deployedComponents().map((component) => [component.name, component]))
  const templateNames = new Set(rows.map((component) => component.name))
  const out: EditorComponent[] = []
  for (const component of rows) {
    if (deployed.has(component.name)) continue
    out.push({
      name: component.name,
      label: component.label,
      description: component.description,
      version: component.version,
      hash: component.hash,
      props: component.document.props.map((prop) => ({
        name: prop.name,
        type: prop.type,
        required: prop.required,
        ...(prop.default !== undefined ? { default: prop.default } : {}),
        ...(prop.options ? { options: prop.options } : {}),
        ...(prop.label ? { label: prop.label } : {}),
        ...(prop.overridable ? { overridable: true } : {}),
      })),
      slots: component.document.slots,
      source: "template",
      hasSource: component.hasSource,
    })
  }
  for (const component of deployed.values()) {
    out.push({
      name: component.name,
      label: component.label,
      description: null,
      ...(component.group ? { group: component.group } : {}),
      version: 1,
      hash: "deployed",
      props: component.props.map((prop) => ({
        name: prop.name,
        type: prop.type,
        required: prop.required,
        ...(prop.default !== undefined ? { default: prop.default } : {}),
        ...(prop.options ? { options: prop.options } : {}),
        ...(prop.label ? { label: prop.label } : {}),
        ...(prop.overridable ? { overridable: true } : {}),
      })),
      slots: component.slots,
      source: "compiled",
      ...(templateNames.has(component.name) ? { overriddenBy: component.path } : {}),
    })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

export async function loadSiteEditor(Astro: AstroGlobal): Promise<SiteEditorScreen | Response> {
  const admin = await requireAdmin(Astro, DESIGN_CAPABILITY)
  if (admin instanceof Response) return admin
  let notice: Notice | null = null
  if (Astro.request.method === "POST") {
    const form = await Astro.request.formData()
    const launch = form.get("do") === "publish"
    try {
      await saveSiteDesign(admin.ctx, { content: parse(form.get("content")), launch })
      return Astro.redirect(`${SITE_EDITOR}?done=${launch ? "published" : "saved"}`, 303)
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      notice = { kind: "error", message: Object.values(error.fields ?? {})[0] ?? error.message }
      Astro.response.status = error.status
    }
  }
  const done = DONE[Astro.url.searchParams.get("done") ?? ""]
  if (done && !notice) notice = { kind: "success", message: done }
  const design = await getSiteDesign(admin.ctx)
  const canLaunch = can(admin.ctx.user, "settings:manage")
  return {
    admin,
    design,
    notice,
    canLaunch,
    images: await images(admin),
    components: await editorComponents(admin),
    patterns: await patternCatalog(admin),
    draft: await getDesignAutosave(admin.ctx).catch(() => null),
    revisions: (await listDesignRevisions(admin.ctx).catch(() => [])).map((revision) => ({
      id: revision.id,
      kind: revision.kind,
      summary: revision.summary,
      authorName: revision.authorName,
      createdAt: revision.createdAt,
    })),
  }
}

export interface DesignCanvas {
  admin: AdminContext
  blocks: BlockNode[]
  stylesheet: string | null
  images: CanvasImage[]
  /** The sample pattern: "Reset" in the Replace menu restores its images. */
  pattern: BlockNode[]
  components: EditorComponent[]
}

/** The canvas iframe: the stored design, or a posted draft (re-render after a layout change). */
export async function loadDesignCanvas(Astro: AstroGlobal): Promise<DesignCanvas | Response> {
  const admin = await requireAdmin(Astro, DESIGN_CAPABILITY)
  if (admin instanceof Response) return admin
  let blocks = (await getSiteDesign(admin.ctx)).content
  if (Astro.request.method === "POST") {
    const draft = parse((await Astro.request.formData()).get("content"))
    blocks = await checkDesign(draft, admin.ctx.platform.db).catch(() => blocks)
  }
  return {
    admin,
    blocks,
    stylesheet: await designStylesheet(blocks),
    images: await images(admin),
    pattern: HOME_DESIGN_PATTERN,
    components: await editorComponents(admin),
  }
}
