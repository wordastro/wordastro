<script lang="ts">
// Markdown entry editor (docs/07 §4.9, docs/20): title, toolbar over a textarea and a preview that
// renders through the site's `fromMarkdown` + `Blocks.astro` endpoint. Posts the body as Markdown.
import { sanitizeHtml } from "@wa/blocks"
import { createI18n } from "@wa/i18n"
import { Carta, MarkdownEditor as CartaEditor } from "carta-md"
import "carta-md/default.css"
import {
  Bold,
  Code,
  Heading,
  Image,
  Italic,
  LayoutTemplate,
  Link,
  List,
  ListOrdered,
  Quote,
  X,
} from "@wa/icons/svelte"
import type { Snippet } from "svelte"
import { tick } from "svelte"
import {
  type EditResult,
  type EditState,
  insertImage,
  insertLink,
  toggleLines,
  wrapSelection,
} from "./markdown/commands.ts"
import {
  type FrontMatterField,
  formatFrontMatter,
  parseFrontMatter,
} from "./markdown/frontmatter.ts"
import MarkdownSidebar from "./markdown/MarkdownSidebar.svelte"
import MarkdownTopBar from "./markdown/MarkdownTopBar.svelte"

interface MarkdownImage {
  id: string
  url: string
  alt: string
  title: string
}

interface MarkdownComponent {
  name: string
  label: string
  props: { name: string; default?: unknown }[]
}

interface Props {
  content: string
  locale: string
  title?: string
  entity?: string
  back?: string | null
  previewUrl?: string | null
  autosaveUrl?: string | null
  published?: boolean
  canPublish?: boolean
  converted?: boolean
  post?: Snippet
  images?: MarkdownImage[]
  components?: MarkdownComponent[]
  /** Entry custom fields for `:field{name}` in the preview. */
  fieldData?: Record<string, unknown>
  /** Collection field definitions for the Code view frontmatter mapping. */
  fields?: FrontMatterField[]
  /** Markdown export endpoint for the entry (null for unsaved entries). */
  markdownUrl?: string | null
  /** Content format the entry is stored in: markdown or mdx. */
  format?: "markdown" | "mdx"
  blockHref?: string | null
}

let {
  content,
  locale,
  title: initialTitle = "",
  entity = "Post",
  back = null,
  previewUrl = null,
  autosaveUrl = null,
  published = false,
  canPublish = true,
  converted = false,
  post,
  images = [],
  components = [],
  fieldData = {},
  fields = [],
  markdownUrl = null,
  format = "markdown",
  blockHref = null,
}: Props = $props()

// svelte-ignore state_referenced_locally
const { t } = createI18n(locale)
// svelte-ignore state_referenced_locally
const initialBody = content
// svelte-ignore state_referenced_locally
let title = $state(initialTitle)
let body = $state(initialBody)
let mode = $state<"write" | "preview" | "code">("write")
// svelte-ignore state_referenced_locally
let contentFormat = $state<"markdown" | "mdx">(format)
let code = $state("")
let codeError = $state("")
let previewHtml = $state("")
let previewError = $state("")
let loading = $state(false)
let mediaOpen = $state(false)
let mediaSearch = $state("")
// svelte-ignore state_referenced_locally
let mediaUploadHref = $state(
  typeof window !== "undefined"
    ? `/wa-admin/media/new?return=${encodeURIComponent(window.location.pathname)}`
    : "/wa-admin/media/new",
)
let componentsOpen = $state(false)
let sidebar = $state(true)
let textarea = $state<HTMLTextAreaElement | null>(null)
let writeHost = $state<HTMLDivElement | null>(null)
const carta = new Carta({ sanitizer: sanitizeHtml })
let autosaveStatus = $state<"idle" | "saving" | "saved" | "error">("idle")
let copyNotice = $state("")
let fileInput = $state<HTMLInputElement | null>(null)
let autosaveTimer: ReturnType<typeof setTimeout> | undefined
let autosaveVersion = 0

// Debounced autosave (docs/07 §4.8): edits become a separate autosave revision after 2 s.
$effect(() => {
  const nextBody = body
  const nextTitle = title
  if (!autosaveUrl) return
  if (nextBody === initialBody && nextTitle === initialTitle) return
  const mine = ++autosaveVersion
  autosaveStatus = "saving"
  if (autosaveTimer) clearTimeout(autosaveTimer)
  autosaveTimer = setTimeout(async () => {
    try {
      const response = await fetch(autosaveUrl, {
        method: "PUT",
        headers: { "content-type": "application/json", "X-WA-Request": "1" },
        body: JSON.stringify({ title: nextTitle, content: nextBody, contentFormat }),
      })
      if (mine !== autosaveVersion) return
      autosaveStatus = response.ok ? "saved" : "error"
    } catch {
      if (mine === autosaveVersion) autosaveStatus = "error"
    }
  }, 2000)
  return () => {
    if (autosaveTimer) clearTimeout(autosaveTimer)
  }
})

// Carta owns the markdown textarea inside its split editor; keep a reference for the toolbar
// commands and attach the keyboard shortcuts to its textarea.
$effect(() => {
  if (mode !== "write" || !writeHost) return
  const host = writeHost
  let frame = 0
  let attached: HTMLTextAreaElement | null = null
  let tries = 0
  const attach = () => {
    const el = host.querySelector<HTMLTextAreaElement>("textarea")
    if (el) {
      attached = el
      textarea = el
      el.addEventListener("keydown", onKeydown)
      return
    }
    if (tries++ < 30) frame = requestAnimationFrame(attach)
  }
  attach()
  return () => {
    cancelAnimationFrame(frame)
    attached?.removeEventListener("keydown", onKeydown)
    if (textarea === attached) textarea = null
  }
})

const filteredImages = $derived.by(() => {
  const term = mediaSearch.trim().toLowerCase()
  if (!term) return images
  return images.filter((image) => `${image.alt} ${image.title}`.toLowerCase().includes(term))
})

const tool =
  "flex size-8 items-center justify-center rounded-xs text-wa-control hover:bg-accent hover:text-primary focus-visible:shadow-wa-focus aria-pressed:bg-wa-control aria-pressed:text-white"
const tab =
  "h-7 rounded-xs px-2 text-admin hover:text-primary focus-visible:shadow-wa-focus aria-pressed:bg-wa-control aria-pressed:text-white"

function apply(command: (state: EditState) => EditResult) {
  if (!textarea) return
  const result = command({
    value: textarea.value,
    selectionStart: textarea.selectionStart,
    selectionEnd: textarea.selectionEnd,
  })
  textarea.value = result.value
  textarea.dispatchEvent(new Event("input", { bubbles: true }))
  body = result.value
  mode = "write"
  void tick().then(() => {
    if (!textarea) return
    textarea.focus()
    textarea.setSelectionRange(result.selectionStart, result.selectionEnd)
  })
}

function onKeydown(event: KeyboardEvent) {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return
  const key = event.key.toLowerCase()
  if (key === "b") {
    event.preventDefault()
    apply((state) => wrapSelection(state, "**"))
  } else if (key === "i") {
    event.preventDefault()
    apply((state) => wrapSelection(state, "*"))
  } else if (key === "k") {
    event.preventDefault()
    apply((state) => insertLink(state))
  }
}

function titleKeydown(event: KeyboardEvent) {
  if (event.key !== "Enter") return
  event.preventDefault()
  textarea?.focus()
}

function pickImage(image: MarkdownImage) {
  apply((state) => insertImage(state, image.alt || image.title, image.url))
  mediaOpen = false
}

function componentDirective(component: MarkdownComponent): string {
  const attrs = Object.fromEntries(
    component.props
      .filter((prop) => "default" in prop && prop.default !== undefined)
      .map((prop) => [prop.name, prop.default]),
  )
  const payload = JSON.stringify({ attrs }, null, 2)
  return `:::wa{type="${component.name}"}\n\`\`\`json\n${payload}\n\`\`\`\n:::\n`
}

function pickComponent(component: MarkdownComponent) {
  const snippet = componentDirective(component)
  const el = textarea
  if (!el) {
    body += snippet
    componentsOpen = false
    return
  }
  const start = el.selectionStart
  const end = el.selectionEnd
  const before = body.slice(0, start)
  const after = body.slice(end)
  const lead = before === "" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n"
  const trail = after === "" || after.startsWith("\n") ? "" : "\n"
  body = before + lead + snippet + trail + after
  componentsOpen = false
  mode = "write"
  void tick().then(() => {
    if (!textarea) return
    const position = before.length + lead.length + snippet.length
    textarea.focus()
    textarea.setSelectionRange(position, position)
  })
}

type FieldInput = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

function fieldInputs(slug: string): FieldInput[] {
  return [...document.querySelectorAll<FieldInput>(`[name="field:${CSS.escape(slug)}"]`)]
}

function readFieldValues(): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const field of fields) {
    const inputs = fieldInputs(field.slug)
    if (inputs.length === 0) continue
    if (field.type === "boolean" || field.type === "trueFalse") {
      out[field.slug] = (inputs[0] as HTMLInputElement).checked
      continue
    }
    if (field.type === "multiSelect" || field.type === "checkbox") {
      out[field.slug] = inputs
        .filter((input) => input instanceof HTMLInputElement && input.checked)
        .map((input) => input.value)
      continue
    }
    const text = inputs[0]?.value ?? ""
    if (text === "") continue
    if (field.type === "number" || field.type === "integer" || field.type === "range") {
      const number = Number(text)
      out[field.slug] = Number.isFinite(number) ? number : text
    } else if (
      field.type === "json" ||
      field.type === "repeater" ||
      field.type === "group" ||
      field.type === "flexibleContent" ||
      field.type === "blocks" ||
      field.type === "object"
    ) {
      try {
        out[field.slug] = JSON.parse(text)
      } catch {
        out[field.slug] = text
      }
    } else {
      out[field.slug] = text
    }
  }
  return out
}

function applyFieldValue(field: FrontMatterField, value: unknown) {
  const inputs = fieldInputs(field.slug)
  if (inputs.length === 0) return
  if (field.type === "boolean" || field.type === "trueFalse") {
    for (const input of inputs)
      if (input instanceof HTMLInputElement) input.checked = Boolean(value)
    return
  }
  if (field.type === "multiSelect" || field.type === "checkbox") {
    const values = Array.isArray(value) ? value.map(String) : []
    for (const input of inputs) {
      if (input instanceof HTMLInputElement) input.checked = values.includes(input.value)
    }
    return
  }
  const text =
    value === null || value === undefined
      ? ""
      : typeof value === "object"
        ? JSON.stringify(value, null, 2)
        : String(value)
  const first = inputs[0]
  if (first) first.value = text
}

function excerptInput(): HTMLInputElement | HTMLTextAreaElement | null {
  return document.querySelector<HTMLInputElement | HTMLTextAreaElement>('[name="excerpt"]')
}

function openCode() {
  const data = readFieldValues()
  code = formatFrontMatter(title, excerptInput()?.value ?? "", data, fields, body)
  codeError = ""
  mode = "code"
}

function updateCode(value: string) {
  code = value
  const parsed = parseFrontMatter(value)
  if (parsed.error) {
    codeError = parsed.error
    return
  }
  const known = new Set(["title", "excerpt", ...fields.map((field) => field.slug)])
  const unknown = Object.keys(parsed.data).filter((key) => !known.has(key))
  if (unknown.length > 0) {
    codeError = `Unknown field: ${unknown.join(", ")}`
    return
  }
  codeError = ""
  body = parsed.body
  if (typeof parsed.data.title === "string") title = parsed.data.title
  const excerpt = excerptInput()
  if (excerpt && typeof parsed.data.excerpt === "string") excerpt.value = parsed.data.excerpt
  for (const field of fields) applyFieldValue(field, parsed.data[field.slug])
}

async function copyMarkdown() {
  const documentText = formatFrontMatter(
    title,
    excerptInput()?.value ?? "",
    readFieldValues(),
    fields,
    body,
  )
  try {
    await navigator.clipboard.writeText(documentText)
    copyNotice = t("Markdown copied.")
  } catch {
    copyNotice = t("Could not copy Markdown.")
  }
}

async function importMarkdown(event: Event) {
  const input = event.currentTarget as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const value = await file.text()
  input.value = ""
  contentFormat = file.name.toLowerCase().endsWith(".mdx") ? "mdx" : "markdown"
  openCode()
  code = value
  updateCode(value)
  if (!codeError) copyNotice = t("Markdown imported.")
}

async function showPreview() {
  mode = "preview"
  loading = true
  previewError = ""
  try {
    const response = await fetch("/wa-admin/preview-content", {
      method: "POST",
      headers: { "content-type": "application/json", "x-wa-request": "1" },
      body: JSON.stringify({ content: body, data: fieldData }),
    })
    if (!response.ok) throw new Error(String(response.status))
    previewHtml = await response.text()
  } catch {
    previewHtml = ""
    previewError = t("The preview could not be rendered.")
  } finally {
    loading = false
  }
}
</script>

<div class="flex min-h-0 flex-1 flex-col bg-card text-wa-control" data-markdown-editor>
  <input type="hidden" name="content" value={body} />
  <input type="hidden" name="content_format" value={contentFormat} />
  <input
    bind:this={fileInput}
    type="file"
    accept=".md,.mdx,text/markdown,text/plain,text/mdx"
    class="hidden"
    data-markdown-import
    onchange={importMarkdown}
  />
  <MarkdownTopBar
    {locale}
    {blockHref}
    {title}
    {entity}
    {back}
    {previewUrl}
    {published}
    {canPublish}
    {sidebar}
    dirty={body !== initialBody || title !== initialTitle}
    onsidebar={() => (sidebar = !sidebar)}
    oncopy={copyMarkdown}
    onimport={() => fileInput?.click()}
    {markdownUrl}
  />
  <div class="flex min-h-0 flex-1">
    <div
      role="region"
      aria-label={t("Content")}
      class="min-w-0 flex-1 overflow-y-auto font-(family-name:--wa-font-body)"
    >
      <div class="mx-auto flex max-w-[1060px] flex-col gap-[30px] px-4 pt-16 pb-40">
        {#if mode !== "code"}
          <textarea
            name="title"
            rows="1"
            aria-label={t("Add title")}
            placeholder={t("Add title")}
            class="w-full field-sizing-content resize-none overflow-hidden bg-transparent p-0 text-[46px] leading-[51px] outline-none placeholder:text-wa-table-cell"
            bind:value={title}
            onkeydown={titleKeydown}
          ></textarea>
        {/if}
        {#if converted}
          <p role="status" class="rounded-md border border-wa-nav-tab px-3 py-2 font-sans text-admin text-muted-foreground">
            {t("This entry used blocks; it is now edited as Markdown and will be saved as Markdown.")}
          </p>
        {/if}
        {#if copyNotice}
          <p role="status" class="font-sans text-admin-xs text-wa-table-cell">{copyNotice}</p>
        {/if}
        {#if autosaveUrl && autosaveStatus !== "idle"}
          <p role="status" class="font-sans text-admin-xs text-wa-table-cell">
            {autosaveStatus === "saved"
              ? t("Draft autosaved.")
              : autosaveStatus === "error"
                ? t("Autosave failed.")
                : t("Saving draft…")}
          </p>
        {/if}
        <div class="flex flex-col gap-3">
          <div
            role="toolbar"
            aria-label={t("Formatting toolbar")}
            class="flex flex-wrap items-center gap-1 border-b border-wa-nav-tab pb-2 text-admin"
          >
            <button type="button" aria-label={t("Bold")} class={tool} onclick={() => apply((state) => wrapSelection(state, "**"))}><Bold size={18} strokeWidth={1.5} /></button>
            <button type="button" aria-label={t("Italic")} class={tool} onclick={() => apply((state) => wrapSelection(state, "*"))}><Italic size={18} strokeWidth={1.5} /></button>
            <button type="button" aria-label={t("Link")} class={tool} onclick={() => apply((state) => insertLink(state))}><Link size={18} strokeWidth={1.5} /></button>
            <button type="button" aria-label={t("Heading")} class={tool} onclick={() => apply((state) => toggleLines(state, "heading"))}><Heading size={18} strokeWidth={1.5} /></button>
            <button type="button" aria-label={t("Bulleted list")} class={tool} onclick={() => apply((state) => toggleLines(state, "bullet"))}><List size={18} strokeWidth={1.5} /></button>
            <button type="button" aria-label={t("Numbered list")} class={tool} onclick={() => apply((state) => toggleLines(state, "numbered"))}><ListOrdered size={18} strokeWidth={1.5} /></button>
            <button type="button" aria-label={t("Quote")} class={tool} onclick={() => apply((state) => toggleLines(state, "quote"))}><Quote size={18} strokeWidth={1.5} /></button>
            <button type="button" aria-label={t("Code")} class={tool} onclick={() => apply((state) => wrapSelection(state, "`"))}><Code size={18} strokeWidth={1.5} /></button>
            <button type="button" aria-label={t("Insert image")} class={tool} aria-pressed={mediaOpen} onclick={() => (mediaOpen = !mediaOpen)}><Image size={18} strokeWidth={1.5} /></button>
            <button type="button" aria-label={t("Insert component")} class={tool} aria-pressed={componentsOpen} onclick={() => (componentsOpen = !componentsOpen)}><LayoutTemplate size={18} strokeWidth={1.5} /></button>
            <span class="flex-1"></span>
            <div role="group" aria-label={t("Editor mode")} class="flex items-center gap-1">
              <button type="button" aria-pressed={mode === "write"} class={tab} onclick={() => (mode = "write")}>{t("Write")}</button>
              <button type="button" aria-pressed={mode === "preview"} class={tab} onclick={showPreview}>{t("Preview")}</button>
              <button type="button" aria-pressed={mode === "code"} class={tab} onclick={openCode}>{t("Code")}</button>
            </div>
          </div>
          {#if mediaOpen}
            <div role="dialog" aria-label={t("Insert image")} class="flex flex-col gap-3 rounded-md border border-wa-nav-tab bg-card p-3">
              <div class="flex items-center justify-between">
                <p class="font-semibold text-admin">{t("Media library")}</p>
                <button type="button" aria-label={t("Close")} class={tool} onclick={() => (mediaOpen = false)}><X size={18} strokeWidth={1.5} /></button>
              </div>
              {#if images.length > 0}
                <div class="flex flex-wrap items-center gap-2">
                  <input
                    type="search"
                    bind:value={mediaSearch}
                    aria-label={t("Search media")}
                    placeholder={t("Search media")}
                    class="h-9 min-w-0 flex-1 rounded-xs border border-wa-control bg-card px-3 text-admin text-wa-control placeholder:text-wa-table-cell focus-visible:shadow-wa-focus"
                  />
                  <a
                    href={mediaUploadHref}
                    target="_blank"
                    rel="noopener"
                    class="inline-flex h-9 items-center rounded-xs border border-primary px-3 text-admin font-medium text-primary hover:bg-background focus-visible:shadow-wa-focus"
                  >{t("Upload files")}</a>
                </div>
              {/if}
              {#if images.length === 0}
                <p class="text-admin text-muted-foreground">{t("No images in the media library yet.")}</p>
              {:else if filteredImages.length === 0}
                <p class="text-admin text-muted-foreground">{t("No media matches your search.")}</p>
              {:else}
                <div class="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {#each filteredImages as image (image.id)}
                    <button
                      type="button"
                      aria-label={image.alt || image.title}
                      class="overflow-hidden rounded-xs border border-wa-nav-tab hover:border-primary focus-visible:shadow-wa-focus"
                      onclick={() => pickImage(image)}
                    >
                      <img src={image.url} alt={image.alt || image.title} class="aspect-square w-full object-cover" />
                    </button>
                  {/each}
                </div>
              {/if}
            </div>
          {/if}
          {#if componentsOpen}
            <div role="dialog" aria-label={t("Insert component")} class="flex flex-col gap-3 rounded-md border border-wa-nav-tab bg-card p-3">
              <div class="flex items-center justify-between">
                <p class="font-semibold text-admin">{t("Components")}</p>
                <button type="button" aria-label={t("Close")} class={tool} onclick={() => (componentsOpen = false)}><X size={18} strokeWidth={1.5} /></button>
              </div>
              {#if components.length === 0}
                <p class="text-admin text-muted-foreground">{t("No components found.")}</p>
              {:else}
                <div class="flex flex-col gap-2">
                  {#each components as component (component.name)}
                    <button
                      type="button"
                      class="flex items-center gap-2 rounded-xs border border-wa-nav-tab px-3 py-2 text-start text-admin hover:border-primary focus-visible:shadow-wa-focus"
                      onclick={() => pickComponent(component)}
                    >
                      <span class="min-w-0 flex-1 truncate font-medium">{component.label}</span>
                      <span class="font-mono text-admin-xs text-wa-table-cell">{component.name}</span>
                    </button>
                  {/each}
                </div>
              {/if}
            </div>
          {/if}
          {#if mode === "write"}
            <div bind:this={writeHost} class="carta-host" data-carta-editor>
              <CartaEditor
                {carta}
                bind:value={body}
                mode="split"
                disableToolbar
                placeholder={t("Write in Markdown…")}
                textarea={{ "aria-label": t("Content") }}
              />
            </div>
          {:else if mode === "code"}
            <div class="flex flex-wrap items-center gap-2 text-admin">
              <label for="content-format" class="text-admin-xs font-semibold uppercase tracking-wide text-wa-table-cell">
                {t("Content format")}
              </label>
              <select
                id="content-format"
                bind:value={contentFormat}
                aria-label={t("Content format")}
                class="h-8 rounded-xs border border-wa-control bg-card px-2 text-admin text-wa-control focus-visible:shadow-wa-focus"
              >
                <option value="markdown">{t("Markdown (.md)")}</option>
                <option value="mdx">{t("MDX (.mdx)")}</option>
              </select>
            </div>
            {#if codeError}<p role="alert" class="text-admin text-destructive">{codeError}</p>{/if}
            <textarea
              value={code}
              rows="24"
              aria-label={t("Document source")}
              spellcheck="false"
              class="min-h-[480px] w-full resize-y rounded-md border border-input bg-card px-3 py-2 font-mono text-admin leading-6 text-wa-control outline-none focus-visible:border-primary focus-visible:shadow-wa-focus"
              oninput={(event) => updateCode(event.currentTarget.value)}
            ></textarea>
          {:else}
            <div class="min-h-[420px] rounded-md border border-wa-nav-tab px-4 py-3">
              {#if loading}
                <p class="text-admin text-muted-foreground">{t("Loading preview…")}</p>
              {:else if previewError}
                <p role="alert" class="text-admin text-destructive">{previewError}</p>
              {:else}
                <div class="space-y-4 leading-7 [&_a]:underline [&_blockquote]:border-s-4 [&_blockquote]:ps-4 [&_cite]:text-sm [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:text-xl [&_h3]:font-semibold [&_img]:h-auto [&_img]:max-w-full [&_ol]:list-decimal [&_ol]:ps-6 [&_ul]:list-disc [&_ul]:ps-6">
                  {@html previewHtml}
                </div>
              {/if}
            </div>
          {/if}
        </div>
      </div>
    </div>
    <aside class="w-[281px] shrink-0 border-s border-wa-nav-tab {sidebar ? '' : 'hidden'}">
      <MarkdownSidebar {locale} {entity} {post} onclose={() => (sidebar = false)} />
    </aside>
  </div>
</div>


<style>
	:global(.carta-font-code) {
		font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
		font-size: 13px;
		line-height: 1.6;
		letter-spacing: normal;
	}
	:global(.carta-host .carta-theme__default.carta-editor) {
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--card);
	}
	:global(.carta-host .carta-theme__default .carta-wrapper) {
		padding: 0 12px;
	}
	:global(.carta-host .carta-theme__default .carta-container > *) {
		margin: 12px 0;
	}
	:global(.carta-host .carta-theme__default .carta-input),
	:global(.carta-host .carta-theme__default .carta-renderer) {
		height: min(62vh, 600px);
		overflow-y: auto;
	}
	:global(.carta-host .carta-renderer) {
		color: var(--foreground);
		line-height: 1.7;
	}
	:global(.carta-host .carta-highlight) {
		color: var(--foreground);
	}
	:global(.carta-host .carta-renderer h1) {
		font-size: 1.75rem;
		font-weight: 700;
		line-height: 1.2;
		margin: 0.75rem 0;
	}
	:global(.carta-host .carta-renderer h2) {
		font-size: 1.4rem;
		font-weight: 700;
		line-height: 1.25;
		margin: 0.75rem 0;
	}
	:global(.carta-host .carta-renderer h3) {
		font-size: 1.15rem;
		font-weight: 600;
		margin: 0.75rem 0;
	}
	:global(.carta-host .carta-renderer p) {
		margin: 0.6rem 0;
	}
	:global(.carta-host .carta-renderer ul) {
		list-style: disc;
		padding-inline-start: 1.5rem;
	}
	:global(.carta-host .carta-renderer ol) {
		list-style: decimal;
		padding-inline-start: 1.5rem;
	}
	:global(.carta-host .carta-renderer a) {
		color: var(--primary);
		text-decoration: underline;
	}
	:global(.carta-host .carta-renderer blockquote) {
		border-inline-start: 3px solid var(--border);
		padding-inline-start: 1rem;
		color: var(--muted-foreground);
	}
	:global(.carta-host .carta-renderer pre) {
		background: var(--muted);
		padding: 0.75rem;
		border-radius: 4px;
		overflow-x: auto;
	}
	:global(.carta-host .carta-renderer img) {
		max-width: 100%;
		height: auto;
	}
</style>
