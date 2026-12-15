<script lang="ts">
import { createI18n } from "@wa/i18n"
import Dialog from "@wa/ui/svelte/dialog/Dialog.svelte"
import { identityVersion } from "./store"

interface MediaImage {
  url: string
  filename: string
  title?: string | null
  alt?: string | null
}
interface Props {
  locale: string
  values: Record<string, string>
  notice: { kind: "success" | "error"; message: string } | null
  images: MediaImage[]
}

let { locale, values, notice, images }: Props = $props()
const { t } = createI18n(locale)
const FIELD =
  "h-9 w-full rounded-xs border border-input bg-card px-2 text-admin text-wa-control outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:shadow-wa-focus"
const LABEL = "text-admin-xs font-semibold uppercase tracking-wide text-wa-control"
const RETURN = "/wa-admin/appearance/identity"

let blogname = $state(values.blogname ?? "")
let blogdescription = $state(values.blogdescription ?? "")
let logo = $state(values.logo ?? "")
let siteIcon = $state(values.site_icon ?? "")
let status = $state<"saved" | "saving" | "error">("saved")
let pickerKind = $state<"logo" | "site_icon" | null>(null)
let mediaSearch = $state("")
let saveTimer: ReturnType<typeof setTimeout> | undefined
let saveSeq = 0
let lastSaved = `${loganKey(blogname, blogdescription, logo, siteIcon)}`

function loganKey(a: string, b: string, c: string, d: string) {
  return `${a}\u0000${b}\u0000${c}\u0000${d}`
}

const filteredImages = $derived.by(() => {
  const term = mediaSearch.trim().toLowerCase()
  if (!term) return images
  return images.filter((image) =>
    `${image.title ?? ""} ${image.filename} ${image.alt ?? ""}`.toLowerCase().includes(term),
  )
})

$effect(() => {
  const snapshot = loganKey(blogname, blogdescription, logo, siteIcon)
  if (snapshot === lastSaved) return
  status = "saving"
  const mine = ++saveSeq
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(async () => {
    try {
      const response = await fetch("/wa-api/options", {
        method: "PATCH",
        headers: { "content-type": "application/json", "X-WA-Request": "1" },
        body: JSON.stringify({
          "site:blogname": blogname.trim(),
          "site:blogdescription": blogdescription.trim(),
          "site:logo": logo.trim(),
          "site:site_icon": siteIcon.trim(),
        }),
      })
      if (mine !== saveSeq) return
      if (response.ok) {
        lastSaved = snapshot
        status = "saved"
        identityVersion.set(identityVersion.get() + 1)
      } else status = "error"
    } catch {
      if (mine === saveSeq) status = "error"
    }
  }, 600)
  return () => {
    if (saveTimer) clearTimeout(saveTimer)
  }
})

function openPicker(kind: "logo" | "site_icon") {
  mediaSearch = ""
  pickerKind = kind
}

function pick(url: string) {
  if (pickerKind === "logo") logo = url
  else if (pickerKind === "site_icon") siteIcon = url
  pickerKind = null
}

function dialogOpen(next: boolean) {
  if (!next) pickerKind = null
}
</script>

<section
  class="flex w-[380px] max-w-[46%] shrink-0 flex-col overflow-hidden rounded-lg bg-card text-wa-control"
  aria-label={t("Identity panel")}
  data-identity-panel
>
  <header class="flex h-14 shrink-0 items-center border-b border-wa-nav-tab px-5">
    <h2 class="text-admin-lg font-semibold text-wa-heading">{t("Identity")}</h2>
  </header>

  {#if notice}
    <div class="px-5 pt-3">
      <div
        role="status"
        class:list={[
          "w-full rounded-wa-card border px-3 py-2 text-admin",
          notice.kind === "error" ? "border-destructive text-destructive" : "border-border text-wa-control",
        ]}
      >
        {t(notice.message)}
      </div>
    </div>
  {/if}

  <form
    method="post"
    class="flex min-h-0 flex-1 flex-col"
    data-identity-form
    onsubmit={(event) => event.preventDefault()}
  >
    <div class="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-5 text-admin">
      <label class="flex flex-col gap-1.5">
        <span class={LABEL}>{t("Site title")}</span>
        <input class={FIELD} name="blogname" bind:value={blogname} maxlength="200" autocomplete="off" />
        <span class="text-admin-xs text-wa-table-cell">
          {t("Displays in your site's layout via the Site Title block.")}
        </span>
      </label>
      <label class="flex flex-col gap-1.5">
        <span class={LABEL}>{t("Site tagline")}</span>
        <input
          class={FIELD}
          name="blogdescription"
          bind:value={blogdescription}
          maxlength="500"
          autocomplete="off"
        />
        <span class="text-admin-xs text-wa-table-cell">
          {t("In a few words, explain what this site is about. Displays in your site's layout via the Site Tagline block.")}
        </span>
      </label>

      {#each [{ kind: "logo", value: logo, label: t("Site logo"), choose: t("Choose logo"), help: t("Displays in your site's layout via the Site Logo block.") }, { kind: "site_icon", value: siteIcon, label: t("Site icon"), choose: t("Choose icon"), help: t("Shown in browser tabs, bookmarks, and mobile apps. It should be square and at least 512 by 512 pixels.") }] as item (item.kind)}
        <div class="flex flex-col gap-1.5">
          <span class={LABEL}>{item.label}</span>
          <input
            type="hidden"
            name={item.kind}
            value={item.value}
            data-identity-input={item.kind}
          />
          {#if item.value}
            <div
              class="mb-1 flex items-center gap-3 rounded-xs border border-wa-nav-tab p-2"
              data-media-row={item.kind}
            >
              <img src={item.value} alt="" class="size-12 rounded-xs object-contain" />
              <button
                type="button"
                data-clear-media={item.kind}
                onclick={() => (item.kind === "logo" ? (logo = "") : (siteIcon = ""))}
                class="text-admin-xs text-primary underline"
              >{t("Remove")}</button>
            </div>
          {/if}
          <button
            type="button"
            onclick={() => openPicker(item.kind)}
            class="h-9 w-full rounded-xs border border-dashed border-primary text-admin font-medium text-primary hover:bg-background focus-visible:shadow-wa-focus"
          >{item.choose}</button>
          <span class="text-admin-xs text-wa-table-cell">{item.help}</span>
        </div>
      {/each}
    </div>
    <div class="flex items-center gap-2 border-t border-wa-nav-tab px-5 py-4 text-admin text-wa-table-cell">
      <span data-identity-status data-state={status} aria-live="polite">
        {status === "saving" ? t("Saving…") : status === "error" ? t("Could not save.") : t("Saved")}
      </span>
    </div>
  </form>

  <Dialog
    open={pickerKind !== null}
    onopenchange={dialogOpen}
    title={t("Choose image")}
    closeLabel={t("Close")}
    class="sm:max-w-[760px]"
  >
    <p class="text-admin text-muted-foreground">
      {t("Drag and drop an image, upload, or choose from your library.")}
    </p>
    <div class="flex flex-wrap items-center gap-2">
      <input
        type="search"
        placeholder={t("Search")}
        aria-label={t("Search media")}
        data-media-search
        bind:value={mediaSearch}
        class="h-9 min-w-0 flex-1 rounded-xs border border-wa-control bg-card px-3 text-admin text-wa-control placeholder:text-wa-table-cell focus-visible:shadow-wa-focus"
      />
      <a
        href={`/wa-admin/media/new?return=${encodeURIComponent(RETURN)}`}
        class="inline-flex h-9 items-center rounded-xs border border-primary px-3 text-admin font-medium text-primary hover:bg-background focus-visible:shadow-wa-focus"
      >{t("Upload files")}</a>
    </div>
    <div class="max-h-[60vh] overflow-y-auto" data-media-dialog>
      {#if images.length === 0}
        <p class="text-wa-table-cell">
          {t("No images in the media library yet. Upload one from Media → Add Media File.")}
        </p>
      {:else if filteredImages.length === 0}
        <p class="py-6 text-center text-wa-table-cell">{t("No media matches your search.")}</p>
      {:else}
        <div class="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {#each filteredImages as image (image.url)}
            <button
              type="button"
              data-pick-media
              data-url={image.url}
              data-label={image.title || image.filename}
              aria-label={image.title || image.filename}
              onclick={() => pick(image.url)}
              class="group flex flex-col gap-1.5 rounded-xs border border-wa-nav-tab p-2 text-start hover:border-primary focus-visible:shadow-wa-focus"
            >
              <img
                src={image.url}
                alt={image.alt ?? image.title ?? image.filename}
                class="aspect-square w-full rounded-xs object-cover"
              />
              <span class="truncate text-admin-xs text-wa-table-cell">
                {image.title || image.filename}
              </span>
            </button>
          {/each}
        </div>
      {/if}
    </div>
  </Dialog>
</section>
