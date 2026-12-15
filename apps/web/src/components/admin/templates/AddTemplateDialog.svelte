<script lang="ts">
import { createI18n } from "@wa/i18n"
import Button from "@wa/ui/svelte/Button"
import Dialog from "@wa/ui/svelte/dialog/Dialog.svelte"

interface PageRow {
  id: string
  title: string | null
  slug: string
}
interface Props {
  locale: string
  pageRows: PageRow[]
  templateError?: string
  options: string[]
}

let { locale, pageRows, templateError = "", options }: Props = $props()
const { t } = createI18n(locale)
let open = $state(false)
let step = $state<"choose" | "custom" | "pages" | "other">("choose")
let option = $state("")
let title = $derived(
  step === "custom"
    ? t("Create custom template")
    : step === "pages"
      ? t("Add template: Page")
      : step === "other"
        ? t("Add template: {option}", { option })
        : t("Add Template"),
)

function reset() {
  step = "choose"
  option = ""
}

function choose(next: string) {
  option = next
  if (next === "Custom template") step = "custom"
  else if (next === "Pages") step = "pages"
  else step = "other"
}
</script>

<Button type="button" class="h-9 gap-1.5 rounded-xs" onclick={() => ((reset(), (open = true)))}>
  {t("Add Template")}
</Button>

<Dialog
  bind:open
  onopenchange={(next) => {
    open = next
    if (next) reset()
  }}
  title={title}
  closeLabel={t("Close")}
  class="sm:max-w-[820px]"
>
  {#if step === "choose"}
    <div>
      <p class="text-admin text-wa-control">{t("Select what the new template should apply to:")}</p>
      <ul class="mt-3 flex flex-col gap-1">
        {#each options as item (item)}
          <li>
            <button
              type="button"
              onclick={() => choose(item)}
              class="flex h-10 w-full items-center justify-between rounded-xs px-3 text-start text-admin text-wa-control hover:bg-background focus-visible:shadow-wa-focus"
            >
              <span>{t(item)}</span>
              <span aria-hidden="true">›</span>
            </button>
          </li>
        {/each}
      </ul>
    </div>
  {:else if step === "custom"}
    <form method="post" class="flex flex-col gap-4">
      <input type="hidden" name="do" value="create-template" />
      <label class="flex flex-col gap-1.5">
        <span class="text-admin-xs font-semibold uppercase tracking-wide">{t("Name")}</span>
        <input
          type="text"
          name="name"
          required
          maxlength="200"
          value="Custom Template"
          class="h-10 w-full rounded-xs border border-primary bg-card px-3 text-admin text-wa-control focus-visible:shadow-wa-focus"
        />
      </label>
      <p class="text-admin text-wa-table-cell">
        {t('Describe the template, e.g. "Post with sidebar". A custom template can be manually applied to any post or page.')}
      </p>
      {#if templateError}
        <p role="alert" class="text-destructive">{t(templateError)}</p>
      {/if}
      <div class="flex items-center justify-end gap-3 pt-2">
        <button
          type="button"
          onclick={reset}
          class="h-9 rounded-xs px-3 font-medium text-primary hover:underline focus-visible:shadow-wa-focus"
        >{t("Back")}</button>
        <button
          type="submit"
          class="h-9 rounded-xs bg-primary px-4 font-medium text-primary-foreground hover:bg-wa-primary-hover focus-visible:shadow-wa-focus"
        >{t("Create")}</button>
      </div>
    </form>
  {:else if step === "pages"}
    <div class="flex flex-col gap-4">
      <p class="text-admin text-wa-control">
        {t("This template will be used only for the specific item chosen.")}
      </p>
      {#if pageRows.length > 0}
        <ul class="flex flex-col divide-y divide-wa-nav-tab rounded-xs border border-wa-nav-tab">
          {#each pageRows as row (row.id)}
            <li>
              <a
                href={`/wa-admin/appearance/pages/${row.id}`}
                class="flex flex-col gap-0.5 px-4 py-2.5 hover:bg-background focus-visible:shadow-wa-focus"
              >
                <span class="text-admin font-medium text-wa-heading">{row.title || row.slug}</span>
                <span class="text-admin-xs text-wa-table-cell">/{row.slug}</span>
              </a>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="text-admin text-wa-table-cell">{t("No pages are available yet.")}</p>
      {/if}
      <div class="flex justify-start">
        <button
          type="button"
          onclick={reset}
          class="h-9 rounded-xs px-3 font-medium text-primary hover:underline focus-visible:shadow-wa-focus"
        >{t("Back")}</button>
      </div>
    </div>
  {:else}
    <div class="flex flex-col gap-4">
      <p class="text-admin text-wa-control">
        {t("Create a template for {option} from the Site Editor canvas.", { option })}
      </p>
      <div class="flex items-center justify-end gap-3">
        <button
          type="button"
          onclick={reset}
          class="h-9 rounded-xs px-3 font-medium text-primary hover:underline focus-visible:shadow-wa-focus"
        >{t("Back")}</button>
        <a
          href="/wa-admin/appearance/editor"
          class="inline-flex h-9 items-center rounded-xs bg-primary px-4 font-medium text-primary-foreground hover:bg-wa-primary-hover focus-visible:shadow-wa-focus"
        >{t("Open Site Editor")}</a>
      </div>
    </div>
  {/if}
</Dialog>
