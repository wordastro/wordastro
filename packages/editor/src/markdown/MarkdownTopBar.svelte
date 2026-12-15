<script lang="ts">
// Markdown editor header: back, document bar, save / preview link / settings / publish, laid out
// like the block editor's top bar so the entry screens keep their full-screen shell.

import { createI18n } from "@wa/i18n"
import { ChevronLeft, Copy, FileText, Laptop, PanelRight, Upload } from "@wa/icons/svelte"
import Button from "@wa/ui/svelte/Button"

interface Props {
  locale: string
  title: string
  entity: string
  back: string | null
  previewUrl: string | null
  published: boolean
  canPublish: boolean
  sidebar: boolean
  dirty: boolean
  onsidebar: () => void
  oncopy?: () => void
  onimport?: () => void
  markdownUrl?: string | null
  blockHref?: string | null
}

let {
  locale,
  title,
  entity,
  back,
  previewUrl,
  published,
  canPublish,
  sidebar,
  dirty,
  onsidebar,
  oncopy,
  onimport,
  markdownUrl = null,
  blockHref = null,
}: Props = $props()
const { t } = createI18n(locale)
const icon =
  "flex size-8 items-center justify-center rounded-xs text-wa-control hover:text-primary focus-visible:shadow-wa-focus disabled:text-wa-table-cell disabled:opacity-50 aria-pressed:bg-wa-control aria-pressed:text-white"
const main = "h-8 px-3 text-admin font-semibold"
</script>

<div role="toolbar" aria-label={t("Editor toolbar")} class="flex h-[65px] shrink-0 items-center gap-2 border-b border-wa-nav-tab bg-card px-2 text-admin">
  {#if back}
    <a href={back} aria-label={t("Back")} class={icon}><ChevronLeft size={24} strokeWidth={1.5} /></a>
  {/if}
  <div class="flex flex-1 justify-center">
    <span class="flex h-8 w-full max-w-[450px] items-center justify-center truncate rounded-sm bg-background px-3">
      {title.trim() || t("No title")} · {entity}
    </span>
  </div>
  {#if oncopy}
    <button type="button" aria-label={t("Copy as Markdown")} title={t("Copy as Markdown")} class={icon} onclick={oncopy}>
      <Copy size={20} strokeWidth={1.5} />
    </button>
  {/if}
  {#if onimport}
    <button type="button" aria-label={t("Import Markdown")} title={t("Import Markdown")} class={icon} onclick={onimport}>
      <Upload size={20} strokeWidth={1.5} />
    </button>
  {/if}
  {#if markdownUrl}
    <a href={markdownUrl} download aria-label={t("Download Markdown")} title={t("Download Markdown")} class={icon}>
      <FileText size={20} strokeWidth={1.5} />
    </a>
  {/if}
  {#if blockHref}
    <a href={blockHref} class="h-8 px-2 text-admin font-medium text-primary hover:underline focus-visible:shadow-wa-focus">{t("Block editor")}</a>
  {/if}
  {#if !published}
    <button type="submit" name="do" value="save" class="h-8 px-3 font-medium hover:text-primary focus-visible:shadow-wa-focus {dirty ? 'text-primary' : 'text-wa-table-cell'}">{t("Save draft")}</button>
  {/if}
  {#if previewUrl}
    <a href={previewUrl} target="_blank" rel="noopener" aria-label={t("Preview in new tab")} class={icon}>
      <Laptop size={24} strokeWidth={1.5} />
    </a>
  {:else}
    <button type="button" aria-label={t("Preview in new tab")} class={icon} disabled>
      <Laptop size={24} strokeWidth={1.5} />
    </button>
  {/if}
  <button type="button" aria-label={t("Settings")} aria-pressed={sidebar} class={icon} onclick={onsidebar}>
    <PanelRight size={24} strokeWidth={1.5} />
  </button>
  {#if published}
    <Button type="submit" name="do" value="save" size="sm" class={main}>{t("Update")}</Button>
  {:else if canPublish}
    <Button type="submit" name="do" value="publish" size="sm" class={main}>{t("Publish")}</Button>
  {:else}
    <Button type="submit" name="do" value="save" size="sm" class={main}>{t("Save")}</Button>
  {/if}
</div>
