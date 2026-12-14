<script lang="ts">
// Block toolbar (docs/07 §4.4) in "Top toolbar" mode: it sits under the top bar for the selection.
import { isSafeHref, newKey } from "@wa/blocks"
import Button from "@wa/ui/svelte/Button"
import { FIELD, getEditorContext, SELECT } from "../context.ts"
import { transformTargets } from "../state/transform.ts"

const { store, t, rich } = getEditorContext()
const node = $derived(store.get(store.selected))
const definition = $derived(node ? store.registry.get(node._type) : undefined)
const targets = $derived(node ? transformTargets(store.registry, node) : [])
const formatting = $derived(Boolean(node && rich.current && rich.key === node._key))
let linking = $state(false)
let href = $state("")
const valid = $derived(href.trim() === "" || isSafeHref(href.trim()))

const keep = (event: MouseEvent) => event.preventDefault()
// `rich.version` moves on every TipTap transaction, so pressed states follow the cursor.
const active = (mark: string) => rich.version >= 0 && Boolean(rich.current?.isActive(mark))
const toggle = (mark: "toggleBold" | "toggleItalic" | "toggleCode") =>
  rich.current?.chain().focus()[mark]().run()

function openLink() {
  href = String(rich.current?.getAttributes("link").href ?? "")
  linking = true
}

function applyLink(event: Event) {
  event.preventDefault()
  const value = href.trim()
  if (!valid) return
  const chain = rich.current?.chain().focus().extendMarkRange("link")
  if (value) chain?.setMark("link", { href: value, key: newKey() }).run()
  else chain?.unsetMark("link").run()
  linking = false
}
</script>

{#if node}
  <div role="toolbar" aria-label={t("Block tools")} class="flex flex-wrap items-center gap-1 border-b border-border px-2 py-1">
    <span class="px-1 text-admin font-medium">{t(definition?.title ?? node._type)}</span>
    {#if targets.length}
      <select
        aria-label={t("Transform to")}
        class="{SELECT} w-auto"
        value=""
        onchange={(event) => {
          const to = event.currentTarget.value
          event.currentTarget.value = ""
          if (to) store.transform(node._key, to)
        }}
      >
        <option value="">{t("Transform to")}</option>
        {#each targets as target}
          <option value={target}>{t(store.registry.get(target)?.title ?? target)}</option>
        {/each}
      </select>
    {/if}
    <Button type="button" variant="ghost" size="sm" onclick={() => store.move(node._key, -1)}>{t("Move up")}</Button>
    <Button type="button" variant="ghost" size="sm" onclick={() => store.move(node._key, 1)}>{t("Move down")}</Button>
    <Button type="button" variant="ghost" size="sm" onclick={() => store.duplicate(node._key)}>{t("Duplicate")}</Button>
    <Button type="button" variant="ghost" size="sm" onclick={() => store.remove(node._key)}>{t("Remove")}</Button>
    {#if formatting}
      <span class="mx-1 h-5 border-s border-border" aria-hidden="true"></span>
      <Button type="button" variant="ghost" size="sm" aria-pressed={active("bold")} onmousedown={keep} onclick={() => toggle("toggleBold")}>{t("Bold")}</Button>
      <Button type="button" variant="ghost" size="sm" aria-pressed={active("italic")} onmousedown={keep} onclick={() => toggle("toggleItalic")}>{t("Italic")}</Button>
      <Button type="button" variant="ghost" size="sm" aria-pressed={active("code")} onmousedown={keep} onclick={() => toggle("toggleCode")}>{t("Inline code")}</Button>
      <Button type="button" variant="ghost" size="sm" onmousedown={keep} onclick={openLink}>{t("Link")}</Button>
    {/if}
  </div>
  {#if linking && formatting}
    <div class="flex flex-wrap items-center gap-2 border-b border-border px-2 py-1">
      <input
        class="{FIELD} max-w-sm"
        type="text"
        aria-label={t("Link URL")}
        aria-invalid={!valid}
        placeholder="https://"
        bind:value={href}
        onkeydown={(event) => {
          if (event.key === "Enter") applyLink(event)
          if (event.key === "Escape") linking = false
        }}
      />
      <Button type="button" size="sm" disabled={!valid} onclick={applyLink}>{t("Apply")}</Button>
      <Button type="button" variant="ghost" size="sm" onclick={() => (linking = false)}>{t("Cancel")}</Button>
      {#if !valid}
        <span role="alert" class="text-admin text-destructive">{t("Only http(s), mailto, tel or relative links")}</span>
      {/if}
    </div>
  {/if}
{/if}
