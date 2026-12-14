<script lang="ts">
// Block tab (docs/07 §4.6): block card, settings generated from attrs, style panels, advanced.
import { editFor } from "../blocks/index.ts"
import { FIELD, getEditorContext, LABEL, SELECT } from "../context.ts"
import { blockIcon } from "../icons.ts"
import { ATTR_LABELS } from "../labels.ts"
import { type Field, fieldsOf } from "./fields.ts"
import StylePanel from "./StylePanel.svelte"

const { store, t } = getEditorContext()
const node = $derived(store.get(store.selected))
const definition = $derived(node ? store.registry.get(node._type) : undefined)
const fields = $derived(
  definition && definition.name !== "core/missing"
    ? fieldsOf(definition, editFor(definition.name).inline)
    : [],
)
const label = (field: Field) => t(ATTR_LABELS[field.key] ?? field.key)
const id = (field: Field) => `attr-${field.key}`
const Icon = $derived(blockIcon(definition?.icon))

function set(key: string, value: unknown) {
  if (node) store.setAttrs(node._key, { [key]: value }, `attr:${node._key}:${key}`)
}
</script>

<section aria-label={t("Block")} class="flex flex-col gap-4 p-4">
  {#if node && definition}
    <div class="flex items-center gap-3">
      <Icon size={24} strokeWidth={1.5} />
      <h3 class="text-admin font-semibold">{t(definition.title)}</h3>
    </div>
    {#if fields.length}
      <fieldset class="flex flex-col gap-3">
        <legend class="mb-2 text-admin font-medium">{t("Settings")}</legend>
        {#each fields as field (field.key)}
          {@const value = node.attrs[field.key]}
          {#if field.kind === "boolean"}
            <label class="flex items-center gap-2 text-admin">
              <input type="checkbox" checked={value === true} onchange={(event) => set(field.key, event.currentTarget.checked || undefined)} />
              {label(field)}
            </label>
          {:else}
            <label class={LABEL} for={id(field)}>
              {label(field)}
              {#if field.kind === "select"}
                <select id={id(field)} class={SELECT} value={String(value ?? "")} onchange={(event) => set(field.key, event.currentTarget.value || undefined)}>
                  {#if field.optional}<option value="">{t("Default")}</option>{/if}
                  {#each field.options as option}<option value={option}>{option}</option>{/each}
                </select>
              {:else}
                <input
                  id={id(field)}
                  class={FIELD}
                  type={field.kind === "number" ? "number" : "text"}
                  value={value === undefined ? "" : String(value)}
                  oninput={(event) => {
                    const raw = event.currentTarget.value
                    set(field.key, raw === "" ? undefined : field.kind === "number" ? Number(raw) : raw)
                  }}
                />
              {/if}
            </label>
          {/if}
        {/each}
      </fieldset>
    {/if}
    <StylePanel {node} supports={definition.supports ?? {}} />
    {#if definition.supports?.className !== false}
      <label class={LABEL} for="block-class-name">
        {t("Additional CSS class(es)")}
        <input
          id="block-class-name"
          class={FIELD}
          value={node.className ?? ""}
          oninput={(event) => {
            const raw = event.currentTarget.value
            const className = raw.trim() ? raw : undefined
            store.update(node._key, (current) => ({ ...current, className }), `class:${node._key}`)
          }}
        />
      </label>
    {/if}
  {:else}
    <p class="text-admin text-muted-foreground">{t("Select a block to see its settings.")}</p>
  {/if}
</section>
