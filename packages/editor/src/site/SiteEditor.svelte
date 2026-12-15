<script lang="ts">
// Appearance → Editor island (docs/09 AIB6): header, the canvas iframe with the home design and
// the AI panel. The canvas reports its tree on every change; Save / Publish post it as the
// surrounding form's hidden `content`.
import { type BlockNode, createCoreRegistry, registerComponentBlocks } from "@wa/blocks"
import { createI18n } from "@wa/i18n"
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Contrast,
  FileText,
  LayoutGrid,
  LayoutTemplate,
  Menu,
  UsersRound,
} from "@wa/icons/svelte"
import Popover from "@wa/ui/svelte/Popover.svelte"
import AiPanel from "../ai/AiPanel.svelte"
import ImageEditor from "../ai/ImageEditor.svelte"
import { Slash } from "../canvas/slash.svelte.ts"
import {
  type ComponentCatalogItem,
  type LibraryImage,
  type PatternCatalogItem,
  setEditorContext,
} from "../context.ts"
import Inserter from "../panels/Inserter.svelte"
import { EditorState } from "../state/editor.svelte.ts"
import { EditorPrefs } from "../state/prefs.svelte.ts"
import { assistantContext } from "./assistant-context.ts"
import BlockSettings from "./BlockSettings.svelte"
import CommandDialog from "./CommandDialog.svelte"
import { type ColorRole, type PaletteColors, suggestPalettes } from "./palette.ts"
import { type CanvasSelection, type Device, type FromCanvas, received, send } from "./protocol.ts"
import RevisionHistory from "./RevisionHistory.svelte"
import SiteTopBar from "./SiteTopBar.svelte"
import type { SectionPlacement, SectionTemplateId } from "./sections.ts"

interface Props {
  content: BlockNode[]
  locale: string
  canvasUrl: string
  /** Publish also launches the site (a setting); without the capability it only saves. */
  canLaunch?: boolean
  /** Recent library images for the left panel's Media tab. */
  images?: LibraryImage[]
  /** Unsaved autosave draft offered for restoring on load. */
  draft?: { content: BlockNode[]; savedAt: string } | null
  /** Template components for the Components tab and the block registry. */
  components?: ComponentCatalogItem[]
  /** Stored section patterns for the Patterns tab. */
  patterns?: PatternCatalogItem[]
  /** Home design revision snapshots for the history dialog. */
  revisions?: {
    id: string
    kind: string
    summary: string
    authorName: string | null
    createdAt: string
  }[]
}

let {
  content: initial,
  locale,
  canvasUrl,
  canLaunch = false,
  images = [],
  draft: initialDraft = null,
  components = [],
  patterns = [],
  revisions = [],
}: Props = $props()
// svelte-ignore state_referenced_locally
const { t } = createI18n(locale)
// The left panel reuses the block inserter, which reads the registry and images from the editor
// context; the tree itself lives in the canvas iframe.
// svelte-ignore state_referenced_locally
const registry = createCoreRegistry()
// svelte-ignore state_referenced_locally
registerComponentBlocks(
  registry,
  components.map((component) => ({
    name: component.name,
    title: component.label,
    description: component.description ?? undefined,
  })),
)
// svelte-ignore state_referenced_locally
const store = new EditorState(registry)
// svelte-ignore state_referenced_locally
setEditorContext({
  store,
  t,
  issues: new Map(),
  rich: { current: null, key: null, version: 0 },
  openInserter: () => {},
  slash: new Slash(),
  images,
  prefs: new EditorPrefs(),
  components,
  patterns,
  locale,
})
/** Blocks that need data first (an image without a URL) come from the Media tab instead. */
const ready = (type: string) => store.registry.get(type)?.attrs.safeParse({}).success ?? false
let inserter = $state(false)
// svelte-ignore state_referenced_locally
const stored = JSON.stringify(initial)
let content = $state(stored)
let canUndo = $state(false)
let canRedo = $state(false)
// svelte-ignore state_referenced_locally
let draft = $state<{ content: BlockNode[]; savedAt: string } | null>(
  initialDraft && JSON.stringify(initialDraft.content) !== stored ? initialDraft : null,
)
let draftStatus = $state<string | null>(null)
let selected = $state<CanvasSelection | null>(null)
let ai = $state(false)
let device = $state<Device>("desktop")
let image = $state<{ key: string; url: string; alt: string } | null>(null)
let commands = $state<"commands" | "help" | null>(null)
let revisionsOpen = $state(false)
let settingsOpen = $state(false)
let frame = $state<HTMLIFrameElement>()

const canvas = (cmd: "undo" | "redo" | "deselect") =>
  send(frame?.contentWindow ?? null, { wa: "cmd", cmd })

function applyPalette(colors: PaletteColors, key: string | null) {
  // Palette colors arrive as state proxies; postMessage needs a plain object.
  const plain = {
    background: colors.background,
    text: colors.text,
    accent: colors.accent,
    muted: colors.muted,
  }
  send(frame?.contentWindow ?? null, { wa: "palette", key, colors: plain })
}

function applyColor(color: string, role: ColorRole, key: string | null) {
  send(frame?.contentWindow ?? null, { wa: "color", key, role, color })
}

function insertSection(
  template: SectionTemplateId,
  targetKey: string | null,
  placement: SectionPlacement,
) {
  send(frame?.contentWindow ?? null, { wa: "section", template, targetKey, placement })
}

const assistantState = $derived(assistantContext(content, selected, { components, patterns }))
const designBlocks = $derived.by<BlockNode[]>(() => {
  try {
    const parsed: unknown = JSON.parse(content)
    return Array.isArray(parsed) ? (parsed as BlockNode[]) : []
  } catch {
    return []
  }
})
const paletteOptions = $derived(suggestPalettes(designBlocks))

function findNode(blocks: BlockNode[], key: string | null): BlockNode | null {
  if (!key) return null
  for (const node of blocks) {
    if (node._key === key) return node
    const child = findNode(node.children ?? [], key)
    if (child) return child
    for (const slot of Object.values(node.slots ?? {})) {
      const nested = findNode(slot, key)
      if (nested) return nested
    }
  }
  return null
}

const selectedNode = $derived(findNode(designBlocks, selected?.key ?? null))
const selectedComponent = $derived(
  selected ? (components.find((component) => component.name === selected.type) ?? null) : null,
)
const updateSelected = (key: string, attrs: Record<string, unknown>) =>
  send(frame?.contentWindow ?? null, { wa: "attrs", key, attrs })

function draftTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })
  } catch {
    return iso
  }
}

let pendingDraft: string | null = null
let savingDraft = false

async function persistDraft() {
  if (savingDraft || !pendingDraft) return
  savingDraft = true
  const value = pendingDraft
  pendingDraft = null
  try {
    const response = await fetch("/wa-api/site-design/autosave", {
      method: "PUT",
      headers: { "content-type": "application/json", "X-WA-Request": "1" },
      body: JSON.stringify({ content: JSON.parse(value) }),
    })
    const body = await response.json().catch(() => null)
    if (response.ok && body?.success) {
      const savedAt = String(body.data?.savedAt ?? new Date().toISOString())
      draftStatus = t("Draft saved at {time}.", { time: draftTime(savedAt) })
    } else {
      draftStatus = t("Draft could not be saved.")
    }
  } catch {
    draftStatus = t("Draft could not be saved.")
  } finally {
    savingDraft = false
    if (pendingDraft) void persistDraft()
  }
}

$effect(() => {
  const value = content
  if (!value || value === stored) return
  const timer = setTimeout(() => {
    pendingDraft = value
    void persistDraft()
  }, 1500)
  return () => clearTimeout(timer)
})

$effect(() => {
  if (!inserter || !frame) return
  const document = frame.contentDocument
  if (!document) return
  const close = () => {
    inserter = false
  }
  document.addEventListener("click", close)
  return () => document.removeEventListener("click", close)
})

function restoreDraft() {
  if (!draft) return
  const blocks = JSON.parse(JSON.stringify(draft.content)) as BlockNode[]
  content = JSON.stringify(blocks)
  send(frame?.contentWindow ?? null, { wa: "replace-blocks", blocks })
  draft = null
  draftStatus = t("Draft restored. Save to keep it.")
}

async function discardDraft() {
  draft = null
  pendingDraft = null
  draftStatus = null
  await fetch("/wa-api/site-design/autosave", {
    method: "DELETE",
    headers: { "X-WA-Request": "1" },
  }).catch(() => {})
}

function onmessage(event: MessageEvent) {
  if (event.source !== frame?.contentWindow) return
  const message = received<FromCanvas>(event)
  if (message?.wa === "state") {
    content = JSON.stringify(message.content)
    canUndo = message.canUndo
    canRedo = message.canRedo
    selected = message.selected
  } else if (message?.wa === "edit-image") {
    image = { key: message.key, url: message.url, alt: message.alt }
  }
}

function onkeydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.code === "KeyK") {
    event.preventDefault()
    commands = "commands"
  }
}

const WIDTHS: Record<Device, string> = {
  desktop: "w-full",
  tablet: "w-[768px]",
  mobile: "w-[390px]",
}
</script>

<svelte:window {onmessage} {onkeydown} oncontextmenu={(event) => event.preventDefault()} />

<input type="hidden" name="content" value={content} />
{#if draft}
  <div
    role="dialog"
    aria-label={t("Autosaved draft")}
    data-draft-banner
    class="fixed top-3 start-1/2 z-50 flex -translate-x-1/2 flex-wrap items-center gap-3 rounded-sm border border-wa-nav-tab bg-card px-4 py-2 text-admin text-wa-control shadow-lg"
  >
    <span>{t("An autosaved draft from {time} is available.", { time: draftTime(draft.savedAt) })}</span>
    <button
      type="button"
      class="h-8 rounded-xs bg-primary px-3 font-medium text-primary-foreground hover:bg-wa-primary-hover focus-visible:shadow-wa-focus"
      onclick={restoreDraft}
    >{t("Restore draft")}</button>
    <button
      type="button"
      class="h-8 rounded-xs border border-wa-control px-3 font-medium hover:text-primary focus-visible:shadow-wa-focus"
      onclick={() => void discardDraft()}
    >{t("Discard draft")}</button>
  </div>
{/if}
<div class="flex min-h-0 flex-1 bg-background" data-site-editor>
  <aside
    class="w-[240px] shrink-0 flex-col bg-sidebar text-sidebar-foreground xl:w-[248px] 2xl:w-[295px] {ai || settingsOpen || inserter ? 'hidden 2xl:flex' : 'hidden lg:flex'}"
    data-design-sidebar
  >
    <div class="flex flex-col gap-5 px-5 pt-5 pb-4">
      <a
        href="/wa-admin"
        aria-label={t("Back to the dashboard")}
        class="flex size-6 items-center justify-start rounded-xs text-sidebar-foreground hover:text-sidebar-primary focus-visible:shadow-wa-focus"
      >
        <ChevronLeft size={24} aria-hidden="true" />
      </a>
      <div>
        <h1 class="text-[23px] leading-tight font-normal text-sidebar-foreground">{t("Design")}</h1>
        <p class="mt-2 max-w-[230px] text-admin leading-snug text-sidebar-accent-foreground">
          {t("Customize the appearance of your website using the block editor.")}
        </p>
      </div>
      <nav aria-label={t("Design sections")}>
        <ul class="flex flex-col gap-0.5 text-admin-lg">
          <li>
            <a href="/wa-admin/appearance/identity" class="flex h-10 items-center gap-3 rounded-xs px-3 text-sidebar-foreground hover:bg-white/10 focus-visible:shadow-wa-focus focus-visible:outline-none">
              <UsersRound size={20} aria-hidden="true" class="shrink-0 opacity-90" />
              <span>{t("Identity")}</span>
            </a>
          </li>
          <li>
            <a href="/wa-admin/appearance/styles" class="flex h-10 items-center gap-3 rounded-xs px-3 text-sidebar-foreground hover:bg-white/10 focus-visible:shadow-wa-focus focus-visible:outline-none">
              <Contrast size={20} aria-hidden="true" class="shrink-0 opacity-90" />
              <span>{t("Styles")}</span>
            </a>
          </li>
          <li>
            <a href="/wa-admin/appearance/posts" class="flex h-10 items-center gap-3 rounded-xs px-3 text-sidebar-foreground hover:bg-white/10 focus-visible:shadow-wa-focus focus-visible:outline-none">
              <FileText size={20} aria-hidden="true" class="shrink-0 opacity-90" />
              <span>{t("Posts")}</span>
              <ChevronRight size={18} aria-hidden="true" class="ms-auto shrink-0 opacity-80" />
            </a>
          </li>
          <li>
            <a href="/wa-admin/appearance/pages" class="flex h-10 items-center gap-3 rounded-xs px-3 text-sidebar-foreground hover:bg-white/10 focus-visible:shadow-wa-focus focus-visible:outline-none">
              <FileText size={20} aria-hidden="true" class="shrink-0 opacity-90" />
              <span>{t("Pages")}</span>
              <ChevronRight size={18} aria-hidden="true" class="ms-auto shrink-0 opacity-80" />
            </a>
          </li>
          <li>
            <a href="/wa-admin/appearance/navigation" class="flex h-10 items-center gap-3 rounded-xs px-3 text-sidebar-foreground hover:bg-white/10 focus-visible:shadow-wa-focus focus-visible:outline-none">
              <Menu size={20} aria-hidden="true" class="shrink-0 opacity-90" />
              <span>{t("Navigation")}</span>
              <ChevronRight size={18} aria-hidden="true" class="ms-auto shrink-0 opacity-80" />
            </a>
          </li>
          <li>
            <a href="/wa-admin/appearance/patterns" class="flex h-10 items-center gap-3 rounded-xs px-3 text-sidebar-foreground hover:bg-white/10 focus-visible:shadow-wa-focus focus-visible:outline-none">
              <LayoutGrid size={20} aria-hidden="true" class="shrink-0 opacity-90" />
              <span>{t("Patterns")}</span>
              <ChevronRight size={18} aria-hidden="true" class="ms-auto shrink-0 opacity-80" />
            </a>
          </li>
          <li>
            <a href="/wa-admin/appearance/templates" class="flex h-10 items-center gap-3 rounded-xs px-3 text-sidebar-foreground hover:bg-white/10 focus-visible:shadow-wa-focus focus-visible:outline-none">
              <LayoutTemplate size={20} aria-hidden="true" class="shrink-0 opacity-90" />
              <span>{t("Templates")}</span>
              <ChevronRight size={18} aria-hidden="true" class="ms-auto shrink-0 opacity-80" />
            </a>
          </li>
        </ul>
      </nav>
    </div>
    <div class="mt-auto flex items-center gap-2 border-t border-white/10 px-5 py-4 text-admin text-sidebar-foreground">
      <Check size={16} aria-hidden="true" />
      <span>{content === stored ? t("Saved") : t("Unsaved changes")}</span>
    </div>
  </aside>

  <div class="flex min-h-0 min-w-0 flex-1 gap-2.5 p-2.5">
    <div class="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg bg-card">
      <SiteTopBar
        {t}
        {canUndo}
        {canRedo}
        dirty={content !== stored}
        {draftStatus}
        {canLaunch}
        {ai}
        settings={settingsOpen}
        {inserter}
        {device}
        onai={() => (ai = !ai)}
        onsettings={() => (settingsOpen = !settingsOpen)}
        oninserter={() => (inserter = !inserter)}
        onhistory={canvas}
        oncommand={() => (commands = "commands")}
        onhelp={() => (commands = "help")}
        onrevisions={() => (revisionsOpen = true)}
        ondevice={(next) => (device = next)}
        onfullscreen={() => document.documentElement.requestFullscreen?.().catch(() => {})}
      />
      <div class="flex min-h-0 flex-1 border-t border-wa-nav-tab">
        {#if inserter}
          <Popover
            open={inserter}
            onclose={() => (inserter = false)}
            label={t("Block inserter")}
            ignoreSelector="[data-inserter-trigger]"
            ignoreFocusOut
            side="bottom"
            align="start"
            class="w-[350px] shrink-0 overflow-hidden rounded-none border-e border-wa-nav-tab bg-card text-wa-control shadow-none"
          >
            <Inserter
              site
              accepts={ready}
              onpick={(type, attrs) => send(frame?.contentWindow ?? null, { wa: "insert", type, attrs })}
              onpattern={(template) => send(frame?.contentWindow ?? null, { wa: "insert-section", template })}
              onblocks={(blocks) => send(frame?.contentWindow ?? null, { wa: "insert-blocks", blocks })}
              onclose={() => (inserter = false)}
            />
          </Popover>
        {/if}
        <div class="flex min-w-0 flex-1 justify-center bg-background">
          <iframe bind:this={frame} src={canvasUrl} title={t("Editor canvas")} class="h-full bg-card {WIDTHS[device]}"></iframe>
        </div>
      </div>
    </div>
    {#if settingsOpen}
      <BlockSettings
        {t}
        {selected}
        node={selectedNode}
        component={selectedComponent}
        definition={selectedNode ? (registry.get(selectedNode._type) ?? null) : null}
        {components}
        {patterns}
        onupdate={updateSelected}
        onclose={() => (settingsOpen = false)}
      />
    {:else if ai}
      <AiPanel {t} {selected} {locale} context={assistantState} blocks={designBlocks} palettes={paletteOptions} onpalette={applyPalette} oncolor={applyColor} oninsert={insertSection} onclose={() => (ai = false)} onclearcontext={() => canvas("deselect")} />
    {/if}
  </div>
</div>
{#if image}
  <ImageEditor
    {t}
    url={image.url}
    alt={image.alt}
    onapply={(url, alt) => updateSelected(image!.key, { url, ...(alt ? { alt } : {}) })}
    onclose={() => (image = null)}
  />
{/if}
{#if revisionsOpen}
  <RevisionHistory {t} {locale} {revisions} onclose={() => (revisionsOpen = false)} />
{/if}
<CommandDialog
  {t}
  bind:mode={commands}
  actions={[
    { label: t("Undo"), disabled: !canUndo, run: () => canvas("undo") },
    { label: t("Redo"), disabled: !canRedo, run: () => canvas("redo") },
    { label: t("Toggle AI assistant"), run: () => (ai = !ai) },
    { label: t("View site"), run: () => window.open("/", "_blank", "noopener") },
    { label: t("Keyboard shortcuts"), run: () => (commands = "help") },
  ]}
/>
