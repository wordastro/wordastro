<script lang="ts">
// The inserter's Media tab: recent library images; a click inserts an Image block with it.
import { getEditorContext } from "../context.ts"
import { DRAG_TYPE } from "../site/protocol.ts"

interface Props {
  onpick: (type: string, attrs?: Record<string, unknown>) => void
  /** Images drag onto the site editor canvas (docs/21 §6). */
  draggable?: boolean
}

let { onpick, draggable = false }: Props = $props()
const { images, t } = getEditorContext()

const attrsOf = (image: (typeof images)[number]) => ({
  mediaId: image.id,
  url: image.url,
  alt: image.alt,
  ...(image.width ? { width: image.width } : {}),
  ...(image.height ? { height: image.height } : {}),
})
const insert = (image: (typeof images)[number]) => onpick("core/image", attrsOf(image))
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
              {draggable}
              ondragstart={(event) =>
                event.dataTransfer?.setData(DRAG_TYPE, JSON.stringify({ type: "core/image", attrs: attrsOf(image) }))}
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
