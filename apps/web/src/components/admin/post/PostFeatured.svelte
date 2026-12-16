<script lang="ts">
import { createI18n } from "@wa/i18n"
import PostPopover from "./PostPopover.svelte"

interface MediaImage {
  id: string
  url: string
  alt?: string | null
  title?: string | null
  filename: string
}
interface Props {
  locale: string
  images: MediaImage[]
  selected: string | null
}

let { locale, images, selected }: Props = $props()
const { t } = createI18n(locale)
// svelte-ignore state_referenced_locally
let selectedId = $state(selected ?? "")
const current = $derived(images.find((image) => image.id === selectedId))
const currentMissing = selected !== null && !images.some((image) => image.id === selected)
</script>

<div class="flex flex-col [anchor-name:--wa-post] [anchor-scope:--wa-post]">
  <button
    type="button"
    popovertarget="post-featured"
    class="flex min-h-10 items-center justify-center border border-wa-nav-tab font-semibold hover:text-primary focus-visible:shadow-wa-focus"
  >
    <img
      data-featured-preview
      src={current?.url}
      alt=""
      hidden={!current}
      class="max-h-48 w-full object-cover"
    />
    <span data-featured-label class:sr-only={Boolean(current)}>{t("Set featured image")}</span>
  </button>
  <PostPopover id="post-featured" title={t("Featured image")} closeLabel={t("Close")}>
    <fieldset class="grid grid-cols-2 gap-2">
      <legend class="sr-only">{t("Featured image")}</legend>
      <label class="col-span-full flex items-center gap-2">
        <input
          type="radio"
          name="featured_media_id"
          value=""
          checked={selectedId === ""}
          onchange={() => (selectedId = "")}
          class="size-4 accent-primary"
        />
        <span>{t("Remove")}</span>
      </label>
      {#if currentMissing && selected}
        <label class="col-span-full flex items-center gap-2">
          <input
            type="radio"
            name="featured_media_id"
            value={selected}
            checked={selectedId === selected}
            onchange={() => (selectedId = selected ?? "")}
            class="size-4 accent-primary"
          />
          <span>{t("Current image")}</span>
        </label>
      {/if}
      {#each images as image (image.id)}
        <label class="relative cursor-pointer has-checked:ring-2 has-checked:ring-primary">
          <input
            type="radio"
            name="featured_media_id"
            value={image.id}
            checked={selectedId === image.id}
            data-url={image.url}
            onchange={() => (selectedId = image.id)}
            class="absolute start-1 top-1 size-4 accent-primary"
          />
          <img
            src={image.url}
            alt={image.alt || image.title || image.filename}
            class="aspect-square w-full object-cover"
          />
        </label>
      {/each}
    </fieldset>
    {#if images.length === 0}
      <p class="text-wa-table-cell">{t("No images in the media library yet.")}</p>
    {/if}
  </PostPopover>
</div>
