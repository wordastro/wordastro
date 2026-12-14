<script lang="ts">
// Block tab (docs/07 §4.6) as in the reference: block card (icon, title, description), the style
// panels, settings generated from attrs and Advanced (HTML anchor, extra classes).
import { cn } from "@wa/ui/lib/utils"
import { editFor } from "../blocks/index.ts"
import { FIELD, getEditorContext, LABEL, SELECT } from "../context.ts"
import { blockIcon } from "../icons.ts"
import { ATTR_LABELS } from "../labels.ts"
import { type Field, fieldsOf } from "./fields.ts"
import StylePanel from "./StylePanel.svelte"
import ToolsPanel from "./ToolsPanel.svelte"

const { store, t } = getEditorContext()
const node = $derived(store.get(store.selected))
const definition = $derived(node ? store.registry.get(node._type) : undefined)
// The toolbar sets the alignment and Advanced holds the anchor.
const fields = $derived(
  definition && definition.name !== "core/missing"
    ? fieldsOf(definition, [...(editFor(definition.name).inline ?? []), "textAlign", "anchor"])
    : [],
)
const anchor = $derived(
  definition?.supports?.anchor && fieldsOf(definition).some((field) => field.key === "anchor"),
)
const label = (field: Field) => t(ATTR_LABELS[field.key] ?? field.key)
const id = (field: Field) => `attr-${field.key}`
const Icon = $derived(blockIcon(definition?.icon))
const HELP = "text-admin-xs text-wa-table-cell"
const TALL = cn(FIELD, "h-10")

function set(key: string, value: unknown) {
  if (node) store.setAttrs(node._key, { [key]: value }, `attr:${node._key}:${key}`)
}
</script>

<section aria-label={t("Block")} class="flex flex-col">
  {#if node && definition}
    <div class="flex flex-col gap-2 border-b border-wa-nav-tab p-4 pb-[15px]">
      <div class="flex items-center gap-3">
        <Icon size={24} strokeWidth={1.5} />
        <h3 class="font-semibold">{t(definition.title)}</h3>
      </div>
      {#if definition.description}<p class="leading-5">{t(definition.description)}</p>{/if}
    </div>
    <StylePanel {node} supports={definition.supports ?? {}} />
    {#if fields.length}
      <ToolsPanel title={t("Settings")} mode="add">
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
      </ToolsPanel>
    {/if}
    {#if anchor || definition.supports?.className !== false}
      <ToolsPanel title={t("Advanced")} mode="fold">
        {#if anchor}
          <div class="flex flex-col gap-2">
            <label class="text-admin-xs font-medium uppercase" for="block-anchor">{t("HTML anchor")}</label>
            <input
              id="block-anchor"
              class={TALL}
              aria-describedby="block-anchor-help"
              value={String(node.attrs.anchor ?? "")}
              oninput={(event) => set("anchor", event.currentTarget.value.trim() || undefined)}
            />
            <p id="block-anchor-help" class={HELP}>
              {t("Enter a word or two, without spaces, to make a unique web address just for this block, called an anchor. Then you can link directly to this section of your page.")}
            </p>
          </div>
        {/if}
        {#if definition.supports?.className !== false}
          <div class="flex flex-col gap-2">
            <label class="text-admin-xs font-medium uppercase" for="block-class-name">{t("Additional CSS class(es)")}</label>
            <input
              id="block-class-name"
              class={TALL}
              aria-describedby="block-class-name-help"
              value={node.className ?? ""}
              oninput={(event) => {
                const raw = event.currentTarget.value
                const className = raw.trim() ? raw : undefined
                store.update(node._key, (current) => ({ ...current, className }), `class:${node._key}`)
              }}
            />
            <p id="block-class-name-help" class={HELP}>{t("Separate multiple classes with spaces.")}</p>
          </div>
        {/if}
      </ToolsPanel>
    {/if}
  {:else}
    <p class="p-4 text-admin text-muted-foreground">{t("Select a block to see its settings.")}</p>
  {/if}
</section>
