<script lang="ts">
// Link URL popover under the block toolbar; only safe hrefs are applied.
import { isSafeHref, newKey } from "@wa/blocks"
import Button from "@wa/ui/svelte/Button"
import { FIELD, getEditorContext } from "../context.ts"

let { onclose }: { onclose: () => void } = $props()
const { t, rich } = getEditorContext()
let href = $state(String(rich.current?.getAttributes("link").href ?? ""))
const valid = $derived(href.trim() === "" || isSafeHref(href.trim()))

function apply(event: Event) {
  event.preventDefault()
  const value = href.trim()
  if (!valid) return
  const chain = rich.current?.chain().focus().extendMarkRange("link")
  if (value) chain?.setMark("link", { href: value, key: newKey() }).run()
  else chain?.unsetMark("link").run()
  onclose()
}
</script>

<div class="absolute top-full start-0 z-30 mt-px flex w-max flex-wrap items-center gap-2 border border-wa-control bg-card p-2">
  <input
    class="{FIELD} w-72"
    type="text"
    aria-label={t("Link URL")}
    aria-invalid={!valid}
    placeholder="https://"
    bind:value={href}
    onkeydown={(event) => {
      if (event.key === "Enter") apply(event)
      if (event.key === "Escape") onclose()
    }}
  />
  <Button type="button" size="sm" disabled={!valid} onclick={apply}>{t("Apply")}</Button>
  <Button type="button" variant="ghost" size="sm" onclick={onclose}>{t("Cancel")}</Button>
  {#if !valid}
    <span role="alert" class="text-admin text-destructive">{t("Only http(s), mailto, tel or relative links")}</span>
  {/if}
</div>
