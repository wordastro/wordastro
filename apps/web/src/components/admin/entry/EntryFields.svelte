<script lang="ts">
// Custom field panels for the entry Post tab (docs/21 §9, docs/11 custom fields): groups fields
// by their field group and renders each control with the widget matching its type.
import type { Field } from "@wa/db"
import { createI18n } from "@wa/i18n"
import { visibleWith } from "./conditions"
import EntryField from "./EntryField.svelte"

interface MediaImage {
  id: string
  url: string
  filename: string
  title?: string | null
  alt?: string | null
}

interface Props {
  locale: string
  fields: Field[]
  fieldGroups: { key: string; title: string; settings: Record<string, unknown> }[]
  entryData: Record<string, unknown>
  images: MediaImage[]
}

let { locale, fields, fieldGroups, entryData, images }: Props = $props()
const { t } = createI18n(locale)

function initialFieldValue(field: Field, data: Record<string, unknown>): unknown {
  const raw = data[field.slug] !== undefined ? data[field.slug] : field.defaultValue
  if (field.type === "boolean" || field.type === "trueFalse") return raw === true
  if (field.type === "multiSelect" || field.type === "checkbox") {
    return Array.isArray(raw) ? raw.map(String) : []
  }
  if (
    field.type === "json" ||
    field.type === "repeater" ||
    field.type === "group" ||
    field.type === "flexibleContent" ||
    field.type === "blocks" ||
    field.type === "object"
  ) {
    if (raw === undefined) return ""
    if (typeof raw === "string") return raw
    return JSON.stringify(raw, null, 2)
  }
  return raw === undefined || raw === null ? "" : String(raw)
}

// svelte-ignore state_referenced_locally
const values = $state<Record<string, unknown>>(
  Object.fromEntries(fields.map((field) => [field.slug, initialFieldValue(field, entryData)])),
)
const knownGroups = new Map(fieldGroups.map((group) => [group.key, group]))
const grouped = fieldGroups
  .map((group) => ({ ...group, fields: fields.filter((field) => field.groupId === group.key) }))
  .filter((group) => group.fields.length > 0)
const ungrouped = fields.filter((field) => !field.groupId || !knownGroups.has(field.groupId))
const visibility = $derived(
  Object.fromEntries(
    fields.map((field) => [field.slug, visibleWith(field.conditional, (slug) => values[slug])]),
  ),
)

function change(slug: string, next: unknown) {
  values[slug] = next
}
</script>

{#if fields.length > 0}
  <div data-entry-fields>
    {#each grouped as group (group.key)}
      <section
        class="flex flex-wrap gap-3 border-b border-wa-nav-tab p-4 text-admin"
        aria-label={group.title}
        data-field-group={group.key}
      >
        <h3 class="text-admin-xs font-medium uppercase text-wa-table-cell">{group.title}</h3>
        {#each group.fields as field (field.slug)}
          <EntryField
            {field}
            value={values[field.slug]}
            visible={visibility[field.slug] ?? true}
            onchange={(next) => change(field.slug, next)}
            {images}
            {t}
          />
        {/each}
      </section>
    {/each}
    {#if ungrouped.length > 0}
      <section class="flex flex-wrap gap-3 border-b border-wa-nav-tab p-4 text-admin" aria-label={t("Custom fields")}>
        {#if grouped.length > 0}
          <h3 class="text-admin-xs font-medium uppercase text-wa-table-cell">{t("Custom fields")}</h3>
        {/if}
        {#each ungrouped as field (field.slug)}
          <EntryField
            {field}
            value={values[field.slug]}
            visible={visibility[field.slug] ?? true}
            onchange={(next) => change(field.slug, next)}
            {images}
            {t}
          />
        {/each}
      </section>
    {/if}
  </div>
{/if}
