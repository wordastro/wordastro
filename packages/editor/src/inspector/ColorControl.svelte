<script lang="ts">
// A colour row of a Block tab panel (swatch + name, as in the reference); it unfolds the theme's
// colour tokens and a free value (`#hex`, `oklch()`, a gradient) for `@wa/style`.
import { FIELD, getEditorContext } from "../context.ts"

interface Props {
  label: string
  value: string
  /** Gradients take free values only. */
  tokens?: readonly string[]
  onchange: (value: string) => void
}

let { label, value, tokens = [], onchange }: Props = $props()
const { t } = getEditorContext()
let open = $state(false)
const id = $props.id()
// A token names a theme colour variable; anything else is a CSS colour.
const swatch = $derived(tokens.includes(value) ? `var(--color-${value})` : value)
</script>

<div class="border border-wa-nav-tab">
  <button
    type="button"
    aria-expanded={open}
    aria-controls={id}
    class="flex h-10 w-full items-center gap-2 px-3 text-start font-semibold hover:text-primary focus-visible:shadow-wa-focus"
    onclick={() => (open = !open)}
  >
    <span
      aria-hidden="true"
      style:--swatch={swatch || undefined}
      class="size-6 shrink-0 rounded-full border border-wa-nav-tab {swatch
        ? 'bg-(image:--swatch) bg-(--swatch)'
        : 'bg-[linear-gradient(-45deg,transparent_47%,var(--color-wa-nav-tab)_47%,var(--color-wa-nav-tab)_53%,transparent_53%)]'}"
    ></span>
    <span class="flex-1 truncate">{label}</span>
    {#if value}<span class="truncate font-normal text-wa-table-cell">{value}</span>{/if}
  </button>
  {#if open}
    <div {id} class="flex flex-col gap-2 border-t border-wa-nav-tab p-3">
      {#if tokens.length}
        <div role="group" aria-label={t("Theme colors")} class="flex flex-wrap gap-2">
          {#each tokens as token}
            <button
              type="button"
              aria-label={token}
              aria-pressed={value === token}
              title={token}
              style:--swatch="var(--color-{token})"
              class="size-7 rounded-full border border-wa-nav-tab bg-(--swatch) focus-visible:shadow-wa-focus aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-wa-control"
              onclick={() => onchange(value === token ? "" : token)}
            ></button>
          {/each}
        </div>
      {/if}
      <input
        class={FIELD}
        aria-label={t("Custom {name}", { name: label })}
        placeholder={t("Token or custom value")}
        {value}
        oninput={(event) => onchange(event.currentTarget.value)}
      />
    </div>
  {/if}
</div>
