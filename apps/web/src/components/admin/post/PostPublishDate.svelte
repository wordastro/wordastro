<script lang="ts">
import { createI18n } from "@wa/i18n"
import Label from "@wa/ui/svelte/Label"
import PostRow from "./PostRow.svelte"

interface Props {
  locale: string
  initialLocal: string
  initialDisplay: string
}

let { locale, initialLocal, initialDisplay }: Props = $props()
const { t } = createI18n(locale)
// svelte-ignore state_referenced_locally
let value = $state(initialLocal)
// svelte-ignore state_referenced_locally
let display = $state(initialDisplay)
</script>

<PostRow name="date" label={t("Publish")} value={display} closeLabel={t("Close")}>
  <Label for="entry-date">{t("Publish date (UTC)")}</Label>
  <input
    id="entry-date"
    name="published_at"
    type="datetime-local"
    {value}
    data-sync="true"
    data-empty={t("Immediately")}
    aria-describedby="entry-date-help"
    oninput={(event) => {
      value = event.currentTarget.value
      display = value || t("Immediately")
    }}
    class="h-10 rounded-xs border border-wa-control px-3 focus-visible:border-primary focus-visible:shadow-wa-focus"
  />
  <p id="entry-date-help" class="text-wa-table-cell">{t("Leave empty to publish immediately.")}</p>
</PostRow>
