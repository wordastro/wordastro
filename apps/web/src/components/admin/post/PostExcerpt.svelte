<script lang="ts">
import { createI18n } from "@wa/i18n"
import Label from "@wa/ui/svelte/Label"
import Textarea from "@wa/ui/svelte/Textarea"
import PostPopover from "./PostPopover.svelte"

interface Props {
  locale: string
  initialExcerpt: string
}

let { locale, initialExcerpt }: Props = $props()
const { t } = createI18n(locale)
// svelte-ignore state_referenced_locally
let excerpt = $state(initialExcerpt)
const LINK = "self-start text-primary underline hover:no-underline focus-visible:shadow-wa-focus"
const emptyLabel = t("Add an excerpt…")
</script>

<div class="flex flex-col [anchor-name:--wa-post] [anchor-scope:--wa-post]">
  <button type="button" popovertarget="post-excerpt" class={`${LINK} text-start`}>
    <span data-value class="line-clamp-4">{excerpt || emptyLabel}</span>
  </button>
  <PostPopover id="post-excerpt" title={t("Excerpt")} closeLabel={t("Close")}>
    <Label for="entry-excerpt" class="sr-only">{t("Excerpt")}</Label>
    <Textarea
      id="entry-excerpt"
      name="excerpt"
      rows={4}
      bind:value={excerpt}
      data-sync="true"
      data-empty={emptyLabel}
    />
    <p class="text-wa-table-cell">{t("Write an excerpt (optional)")}</p>
  </PostPopover>
</div>
