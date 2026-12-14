<script lang="ts">
// The inserter's Media tab: recent library images; a click inserts an Image block with it.
import { getEditorContext } from "../context.ts"

let { onpick }: { onpick: (type: string, attrs?: Record<string, unknown>) => void } = $props()
const { images, t } = getEditorContext()

function insert(image: (typeof images)[number]) {
  onpick("core/image", {
    mediaId: image.id,
    url: image.url,
    alt: image.alt,
    ...(image.width ? { width: image.width } : {}),
    ...(image.height ? { height: image.height } : {}),
  })
}
</script>

<div class="flex min-h-0 flex-1 flex-col">
  <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
    <h3 class="px-3 py-2">{t("Library images")}</h3>
    {#if images.length}
      <ul class="grid grid-cols-2 gap-2">
        {#each images as image (image.id)}
          <li>
            <button
              type="button"
              aria-label={t("Insert {name}", { name: image.title })}
              class="block aspect-square w-full overflow-hidden rounded-xs bg-background focus-visible:shadow-wa-focus"
              onclick={() => insert(image)}
            >
              <img src={image.url} alt="" class="size-full object-cover" loading="lazy" />
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="px-3 text-wa-table-cell">{t("No images in the media library yet.")}</p>
    {/if}
  </div>
  <div class="p-4">
    <a
      href="/wa-admin/media"
      target="_blank"
      rel="noopener"
      class="flex h-10 items-center justify-center rounded-xs border border-primary font-semibold text-primary hover:text-wa-primary-strong focus-visible:shadow-wa-focus"
    >
      {t("Open Media Library")}
    </a>
  </div>
</div>
