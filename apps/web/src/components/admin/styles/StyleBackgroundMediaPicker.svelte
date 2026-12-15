<script lang="ts">
import { setStyleToken } from "./store"

interface MediaImage {
  url: string
  alt?: string | null
  filename: string
  title?: string | null
}
interface Labels {
  search: string
  upload: string
  empty: string
  noMatch: string
}
interface Props {
  images: MediaImage[]
  labels: Labels
  returnTo: string
}

let { images, labels, returnTo }: Props = $props()
let query = $state("")
const filtered = $derived.by(() => {
  const term = query.trim().toLowerCase()
  if (!term) return images
  return images.filter((image) =>
    `${image.title ?? ""} ${image.filename} ${image.alt ?? ""}`.toLowerCase().includes(term),
  )
})

function pick(event: MouseEvent, url: string) {
  setStyleToken("backgroundImage", url)
  const content = (event.currentTarget as HTMLElement).closest('[data-slot="dialog-content"]')
  content?.querySelector<HTMLButtonElement>('[data-slot="dialog-close"]')?.click()
}
</script>

<div class="flex flex-wrap items-center gap-2">
  <input
    type="search"
    placeholder={labels.search}
    aria-label={labels.search}
    data-background-search
    bind:value={query}
    class="h-9 min-w-0 flex-1 rounded-xs border border-wa-control bg-card px-3 text-admin text-wa-control placeholder:text-wa-table-cell focus-visible:shadow-wa-focus"
  />
  <a
    href={`/wa-admin/media/new?return=${encodeURIComponent(returnTo)}`}
    class="inline-flex h-9 items-center rounded-xs border border-primary px-3 text-admin font-medium text-primary hover:bg-background focus-visible:shadow-wa-focus"
  >{labels.upload}</a>
</div>
<div class="max-h-[60vh] overflow-y-auto">
  {#if images.length === 0}
    <p class="text-wa-table-cell">{labels.empty}</p>
  {:else if filtered.length === 0}
    <p class="py-6 text-center text-wa-table-cell">{labels.noMatch}</p>
  {:else}
    <div class="grid grid-cols-3 gap-3 sm:grid-cols-4">
      {#each filtered as image (image.url)}
        <button
          type="button"
          data-pick-background
          data-url={image.url}
          aria-label={image.title || image.filename}
          onclick={(event) => pick(event, image.url)}
          class="group flex flex-col gap-1.5 rounded-xs border border-wa-nav-tab p-2 text-start hover:border-primary focus-visible:shadow-wa-focus"
        >
          <img
            src={image.url}
            alt={image.alt ?? image.title ?? image.filename}
            class="aspect-[4/3] w-full rounded-xs object-cover"
          />
          <span class="truncate text-admin-xs text-wa-table-cell">{image.title || image.filename}</span>
        </button>
      {/each}
    </div>
  {/if}
</div>
