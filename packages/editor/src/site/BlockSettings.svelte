<script lang="ts">
// Right-side block settings (docs/07 §4.6, docs/21 §6): edits the selected template/deployed
// component's props based on the catalog field definitions; changes go to the canvas via message.
import type { BlockNode } from "@wa/blocks"
import type { WaI18n } from "@wa/i18n"
import { X } from "@wa/icons/svelte"
import { type ComponentCatalogItem, FIELD, LABEL, SELECT } from "../context.ts"
import type { CanvasSelection } from "./protocol.ts"

interface Props {
  t: WaI18n["t"]
  selected: CanvasSelection | null
  node: BlockNode | null
  component: ComponentCatalogItem | null
  onupdate: (key: string, attrs: Record<string, unknown>) => void
  onclose: () => void
}

let { t, selected, node, component, onupdate, onclose }: Props = $props()
const fields = $derived(component?.props ?? [])
const fieldValue = (name: string, fallback?: unknown) =>
  node && name in node.attrs ? node.attrs[name] : fallback
const set = (name: string, value: unknown) => {
  if (node) onupdate(node._key, { [name]: value })
}
const hasValue = (name: string) =>
  Boolean(node && name in node.attrs && node.attrs[name] !== undefined)
</script>

<aside aria-label={t("Block settings")} class="flex h-full w-[340px] shrink-0 flex-col border-s border-wa-nav-tab bg-card text-admin text-wa-control">
  <div class="flex h-[68px] shrink-0 items-center justify-between gap-2 border-b border-wa-nav-tab px-4">
    <h2 class="text-[15px] font-semibold">{t("Block settings")}</h2>
    <button type="button" aria-label={t("Close")} class="flex size-8 items-center justify-center rounded-xs hover:text-primary focus-visible:shadow-wa-focus" onclick={onclose}>
      <X size={22} strokeWidth={1.5} />
    </button>
  </div>
  <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
    {#if !node || !selected}
      <p class="text-wa-table-cell">{t("Select a block to see its settings.")}</p>
    {:else}
      <div class="flex flex-col gap-1">
        <p class="font-semibold">{selected.title}</p>
        <p class="font-mono text-admin-xs text-wa-table-cell">{node._type}</p>
      </div>
      {#if !component}
        <p class="text-wa-table-cell">{t("This block has no component settings.")}</p>
      {:else if fields.length === 0}
        <p class="text-wa-table-cell">{t("This component has no editable properties.")}</p>
      {:else}
        {#each fields as field (field.name)}
          {@const value = fieldValue(field.name, field.default)}
          {@const id = `setting-${node._key}-${field.name}`}
          {#if field.type === "boolean"}
            <label class="flex items-center gap-2" for={id}>
              <input
                {id}
                type="checkbox"
                checked={Boolean(value)}
                onchange={(event) => set(field.name, event.currentTarget.checked)}
              />
              <span>{t(field.label ?? field.name)}</span>
            </label>
          {:else if field.type === "select" && field.options?.length}
            <label class={LABEL} for={id}>
              <span>{t(field.label ?? field.name)}</span>
              <select
                {id}
                class={SELECT}
                value={String(value ?? "")}
                onchange={(event) => set(field.name, event.currentTarget.value)}
              >
                {#each field.options as option (option)}
                  <option value={option}>{option}</option>
                {/each}
              </select>
            </label>
          {:else if field.type === "number"}
            <label class={LABEL} for={id}>
              <span>{t(field.label ?? field.name)}</span>
              <input
                {id}
                class={FIELD}
                type="number"
                value={value === undefined ? "" : String(value)}
                oninput={(event) => {
                  const raw = event.currentTarget.value
                  set(field.name, raw === "" ? undefined : Number(raw))
                }}
              />
            </label>
          {:else if field.type === "markdown" || field.type === "textarea" || field.type === "richText"}
            <label class={LABEL} for={id}>
              <span>{t(field.label ?? field.name)}</span>
              <textarea
                {id}
                rows="4"
                class={`${FIELD} h-auto py-2`}
                value={value === undefined ? "" : String(value)}
                oninput={(event) => set(field.name, event.currentTarget.value)}
              ></textarea>
            </label>
          {:else if field.type === "json" || field.type === "repeater" || field.type === "object"}
            <label class={LABEL} for={id}>
              <span>{t(field.label ?? field.name)}</span>
              <textarea
                {id}
                rows="4"
                spellcheck="false"
                class={`${FIELD} h-auto py-2 font-mono`}
                value={value === undefined ? "" : JSON.stringify(value, null, 2)}
                oninput={(event) => {
                  const raw = event.currentTarget.value.trim()
                  if (!raw) {
                    set(field.name, undefined)
                    return
                  }
                  try {
                    set(field.name, JSON.parse(raw))
                  } catch {
                    // keep the previous valid value while typing invalid JSON
                  }
                }}
              ></textarea>
            </label>
          {:else}
            <label class={LABEL} for={id}>
              <span>{t(field.label ?? field.name)}</span>
              <input
                {id}
                class={FIELD}
                value={value === undefined ? "" : String(value)}
                oninput={(event) => set(field.name, event.currentTarget.value)}
              />
            </label>
          {/if}
          {#if hasValue(field.name) && field.default !== undefined && value !== field.default}
            <button
              type="button"
              class="-mt-3 self-start text-admin-xs text-primary underline hover:no-underline focus-visible:shadow-wa-focus"
              onclick={() => set(field.name, field.default)}
            >{t("Reset to default")}</button>
          {/if}
        {/each}
      {/if}
    {/if}
  </div>
</aside>
