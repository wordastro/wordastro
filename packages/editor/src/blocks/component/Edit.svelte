<script lang="ts">
import type { BlockNode } from "@wa/blocks"
import { FIELD, getEditorContext, LABEL, SELECT } from "../../context.ts"

let { node }: { node: BlockNode } = $props()
const { store, t, components = [] } = getEditorContext()
const definition = $derived(store.registry.get(node._type))
const item = $derived(components.find((component) => component.name === node._type))
const fields = $derived(item?.props ?? [])
const fieldValue = (name: string, fallback?: unknown) =>
  name in node.attrs ? node.attrs[name] : fallback
const set = (name: string, value: unknown) =>
  store.setAttrs(node._key, { [name]: value }, `component:${node._key}`)
</script>

<div class="flex flex-col gap-3 rounded-sm border border-dashed border-border p-3 font-sans text-admin">
  <div class="flex flex-wrap items-center gap-2">
    <span class="font-semibold text-foreground">{t(definition?.title ?? item?.label ?? node._type)}</span>
    <span class="font-mono text-admin-xs text-muted-foreground">{node._type}</span>
  </div>
  {#each fields as field (field.name)}
    {@const value = fieldValue(field.name, field.default)}
    {@const id = `component-${node._key}-${field.name}`}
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
        {t(field.label ?? field.name)}
        <select
          {id}
          class={SELECT}
          value={String(value ?? "")}
          onchange={(event) => set(field.name, event.currentTarget.value || undefined)}
        >
          {#each field.options as option (option)}
            <option value={option}>{option}</option>
          {/each}
        </select>
      </label>
    {:else if field.type === "number"}
      <label class={LABEL} for={id}>
        {t(field.label ?? field.name)}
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
    {:else}
      <label class={LABEL} for={id}>
        {t(field.label ?? field.name)}
        <input
          {id}
          class={FIELD}
          value={value === undefined ? "" : String(value)}
          oninput={(event) => set(field.name, event.currentTarget.value)}
        />
      </label>
    {/if}
  {/each}
</div>
