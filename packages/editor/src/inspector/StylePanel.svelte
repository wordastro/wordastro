<script lang="ts">
// Style panels (docs/07 §4.6) opened by `supports`; they only write the `style` object.
// Turning it into classes is `@wa/style`'s job at render time (docs/08).
import type { BlockNode, BlockSupports } from "@wa/blocks"
import { msg } from "@wa/i18n"
import { FIELD, getEditorContext, LABEL } from "../context.ts"
import { setStyleAt, styleAt } from "./fields.ts"

let { node, supports }: { node: BlockNode; supports: BlockSupports } = $props()
const { store, t } = getEditorContext()

const PANELS = [
  {
    title: msg("Color"),
    on: (s: BlockSupports) => Boolean(s.color),
    controls: [
      { path: ["color", "text"], label: msg("Text color") },
      { path: ["color", "background"], label: msg("Background") },
    ],
  },
  {
    title: msg("Typography"),
    on: (s: BlockSupports) => Boolean(s.typography),
    controls: [{ path: ["typography", "fontSize"], label: msg("Font size") }],
  },
  {
    title: msg("Dimensions"),
    on: (s: BlockSupports) => Boolean(s.spacing || s.dimensions),
    controls: [
      { path: ["spacing", "padding", "all"], label: msg("Padding") },
      { path: ["spacing", "margin", "all"], label: msg("Margin") },
    ],
  },
]
const panels = $derived(PANELS.filter((panel) => panel.on(supports)))

function set(path: string[], value: string) {
  store.update(
    node._key,
    (current) => {
      const style = setStyleAt(current.style, path, value.trim())
      return { ...current, style: Object.keys(style).length ? style : undefined }
    },
    `style:${node._key}:${path.join(".")}`,
  )
}
</script>

{#each panels as panel (panel.title)}
  <fieldset class="flex flex-col gap-3">
    <legend class="mb-2 text-admin font-medium">{t(panel.title)}</legend>
    {#each panel.controls as control (control.label)}
      {@const id = `style-${control.path.join("-")}`}
      <label class={LABEL} for={id}>
        {t(control.label)}
        <input
          {id}
          class={FIELD}
          value={styleAt(node.style, control.path)}
          placeholder={t("Token or custom value")}
          oninput={(event) => set(control.path, event.currentTarget.value)}
        />
      </label>
    {/each}
  </fieldset>
{/each}
