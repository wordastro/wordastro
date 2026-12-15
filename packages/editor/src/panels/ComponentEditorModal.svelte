<script lang="ts">
// Template component code editor and AI generator (docs/21 §10.2–10.5): compiles the restricted
// Astro subset through the admin compiler endpoint, validates it, and saves the document through
// the versioned components API.
import { X } from "@wa/icons/svelte"
import { onMount } from "svelte"
import { chatErrorText, requestChat } from "../ai/chat.ts"
import { getEditorContext } from "../context.ts"

interface Props {
  onclose: () => void
  /** Existing template component name to edit; null creates a new component. */
  editName?: string | null
}

let { onclose, editName = null }: Props = $props()
const editing = Boolean(editName)
const { t, locale = "en" } = getEditorContext()

const DEFAULT_SOURCE = `---
interface Props {
  title?: string
}
const { title = "Hello" } = Astro.props
---
<section class="flex flex-col gap-2 border p-4">
  <h2 class="text-2xl font-bold">{title}</h2>
  <slot />
</section>`

// svelte-ignore state_referenced_locally
let componentName = $state(editName ?? "site/HelloCard")
let source = $state(DEFAULT_SOURCE)
let aiPrompt = $state("")
let errors = $state<string[]>([])
let notice = $state("")
let busy = $state(false)

onMount(async () => {
  if (!editName) return
  busy = true
  try {
    const [namespace = "site", name = ""] = editName.split("/")
    const response = await fetch(
      `/wa-api/components/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
    )
    const body = (await response.json().catch(() => null)) as {
      success?: boolean
      data?: { source?: string | null }
      error?: { message?: string }
    } | null
    if (!response.ok || !body?.success || !body.data) {
      errors = [body?.error?.message ?? `Load failed (${response.status})`]
      return
    }
    source = body.data.source ?? ""
    if (!source) errors = [t("This component has no stored source.")]
  } catch (error) {
    errors = [error instanceof Error ? error.message : String(error)]
  } finally {
    busy = false
  }
})

async function compileSource(): Promise<unknown> {
  const response = await fetch("/wa-admin/appearance/components/compile", {
    method: "POST",
    headers: { "content-type": "application/json", "X-WA-Request": "1" },
    body: JSON.stringify({ source }),
  })
  const body = (await response.json().catch(() => null)) as {
    success?: boolean
    data?: { document?: unknown }
    error?: { message?: string; errors?: { line: number; column: number; message: string }[] }
  } | null
  if (!response.ok || !body?.success || !body.data?.document) {
    const detail =
      body?.error?.errors?.map((error) => `${error.line}:${error.column} ${error.message}`) ?? []
    errors = detail.length
      ? detail
      : [body?.error?.message ?? `Compile failed (${response.status})`]
    throw new Error(body?.error?.message ?? t("Compile failed."))
  }
  errors = []
  return body.data.document
}

async function checkSource() {
  busy = true
  notice = ""
  try {
    await compileSource()
    notice = t("Template is valid.")
  } catch (error) {
    notice = error instanceof Error ? error.message : String(error)
  } finally {
    busy = false
  }
}

async function generateSource() {
  const prompt = aiPrompt.trim()
  if (!prompt || busy) return
  busy = true
  errors = []
  notice = t("Generating component…")
  try {
    const reply = await requestChat([{ from: "user", text: prompt }], {
      mode: "component",
      locale,
    })
    const fenced = /```(?:astro)?\s*\n([\s\S]*?)```/.exec(reply)
    source = (fenced?.[1] ?? reply).trim()
    await compileSource()
    notice = t("Component generated and validated.")
  } catch (error) {
    errors = [chatErrorText(error, t)]
    notice = ""
  } finally {
    busy = false
  }
}

async function saveComponent() {
  const name = componentName.trim()
  if (!/^(theme|site)\/[A-Za-z][\w-]{0,62}$/.test(name)) {
    errors = [t("Use theme/<Name> or site/<Name>.")]
    return
  }
  busy = true
  notice = t("Saving component…")
  try {
    const document = (await compileSource()) as { assets?: unknown[] }
    if (document.assets && document.assets.length > 0) {
      throw new Error(t("Components with islands or scripts need wa component push."))
    }
    const response = await fetch("/wa-api/components", {
      method: "POST",
      headers: { "content-type": "application/json", "X-WA-Request": "1" },
      body: JSON.stringify({ name, document, source }),
    })
    const body = (await response.json().catch(() => null)) as {
      success?: boolean
      error?: { message?: string }
    } | null
    if (!response.ok || !body?.success) {
      throw new Error(body?.error?.message ?? `Save failed (${response.status})`)
    }
    window.location.reload()
  } catch (error) {
    notice = error instanceof Error ? error.message : String(error)
  } finally {
    busy = false
  }
}
</script>

<div class="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-6">
  <div
    role="dialog"
    aria-modal="true"
    aria-label={editing ? t("Edit component") : t("New component")}
    class="flex max-h-[90vh] w-full max-w-[720px] flex-col gap-3 overflow-y-auto rounded-sm border border-wa-control bg-card p-4 text-admin text-wa-control shadow-lg"
  >
    <div class="flex items-center justify-between gap-3">
      <h2 class="font-semibold">{editing ? t("Edit component") : t("New component")}</h2>
      <button
        type="button"
        aria-label={t("Close")}
        class="flex size-7 items-center justify-center hover:text-primary focus-visible:shadow-wa-focus"
        onclick={onclose}
      >
        <X size={20} strokeWidth={1.5} />
      </button>
    </div>
    <label class="flex flex-col gap-1">
      <span class="text-admin-xs font-medium uppercase">{t("Component name")}</span>
      <input
        class="h-9 rounded-xs border border-input bg-card px-2 font-mono outline-none focus-visible:border-primary focus-visible:shadow-wa-focus"
        bind:value={componentName}
        onkeydown={(event) => event.key === "Enter" && event.preventDefault()}
      />
    </label>
    <div class="flex gap-2">
      <textarea
        rows="2"
        class="min-h-10 flex-1 resize-y rounded-xs border border-input bg-card px-2 py-1.5 outline-none focus-visible:border-primary focus-visible:shadow-wa-focus"
        placeholder={t("Describe the component for AI…")}
        aria-label={t("Describe the component for AI…")}
        bind:value={aiPrompt}
      ></textarea>
      <button
        type="button"
        disabled={busy || !aiPrompt.trim()}
        class="h-9 shrink-0 rounded-xs bg-primary px-3 font-medium text-primary-foreground hover:bg-wa-primary-hover focus-visible:shadow-wa-focus disabled:opacity-40"
        onclick={generateSource}
      >{t("Generate with AI")}</button>
    </div>
    <label class="flex flex-col gap-1">
      <span class="text-admin-xs font-medium uppercase">{t("Component source")}</span>
      <textarea
        rows="15"
        spellcheck="false"
        class="w-full resize-y rounded-xs border border-input bg-card p-2 font-mono text-admin outline-none focus-visible:border-primary focus-visible:shadow-wa-focus"
        bind:value={source}
      ></textarea>
    </label>
    {#if errors.length > 0}
      <ul
        role="alert"
        class="flex flex-col gap-1 rounded-xs border border-wa-notice-error-border bg-wa-notice-error p-2 text-destructive"
      >
        {#each errors as message}<li>{message}</li>{/each}
      </ul>
    {/if}
    {#if notice}<p role="status" class="text-wa-table-cell">{notice}</p>{/if}
    <div class="flex items-center justify-end gap-2">
      <button
        type="button"
        disabled={busy}
        class="h-9 rounded-xs border border-wa-control px-3 font-medium hover:text-primary focus-visible:shadow-wa-focus disabled:opacity-40"
        onclick={checkSource}
      >{t("Check")}</button>
      <button
        type="button"
        disabled={busy}
        class="h-9 rounded-xs bg-primary px-3 font-medium text-primary-foreground hover:bg-wa-primary-hover focus-visible:shadow-wa-focus disabled:opacity-40"
        onclick={saveComponent}
      >{t("Save component")}</button>
    </div>
  </div>
</div>
