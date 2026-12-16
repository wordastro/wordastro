<script lang="ts">
import ConditionEditor from "./ConditionEditor.svelte"
import { type FieldRowState, OPERATORS } from "./types"

interface Props {
  field: FieldRowState
  types: string[]
  t: (message: string) => string
  onremove: () => void
}

let { field, types, t, onremove }: Props = $props()
const FIELD =
  "h-9 w-full rounded-xs border border-input bg-card px-2 text-admin text-wa-control outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:shadow-wa-focus"
const rowClass =
  "grid grid-cols-1 gap-2 border-b border-wa-nav-tab py-3 md:grid-cols-12 md:items-start"
</script>

<div class={rowClass} data-field-row>
  <label class="md:col-span-4">
    <span class="sr-only">{t("Label")}</span>
    <input class={FIELD} data-field-label placeholder={t("Label")} bind:value={field.label} />
  </label>
  <label class="md:col-span-3">
    <span class="sr-only">{t("Name")}</span>
    <input class={FIELD} data-field-name placeholder={t("Name")} bind:value={field.name} />
  </label>
  <label class="md:col-span-2">
    <span class="sr-only">{t("Type")}</span>
    <select class={FIELD} data-field-type bind:value={field.type}>
      {#each types as type (type)}
        <option value={type}>{type}</option>
      {/each}
    </select>
  </label>
  <label class="flex items-center gap-2 md:col-span-1 md:pt-2">
    <input type="checkbox" data-field-required bind:checked={field.required} />
    <span>{t("Required")}</span>
  </label>
  <button
    type="button"
    data-remove-field
    aria-label={t("Remove field")}
    class="h-9 w-full rounded-xs border border-wa-control px-2 hover:text-primary focus-visible:shadow-wa-focus md:col-span-2"
    onclick={onremove}
  >{t("Remove")}</button>
  <label class="md:col-span-4">
    <span class="sr-only">{t("Options")}</span>
    <input
      class={FIELD}
      data-field-options
      placeholder={t("Options (comma separated)")}
      bind:value={field.options}
    />
  </label>
  <label class="md:col-span-3">
    <span class="sr-only">{t("Default value")}</span>
    <input
      class={FIELD}
      data-field-default
      placeholder={t("Default value")}
      bind:value={field.defaultValue}
    />
  </label>
  <label class="md:col-span-5">
    <span class="sr-only">{t("Instructions")}</span>
    <input class={FIELD} data-field-instructions placeholder={t("Instructions")} bind:value={field.instructions} />
  </label>
  <label class="md:col-span-4">
    <span class="sr-only">{t("Show when field")}</span>
    <input class={FIELD} data-field-cond-field placeholder={t("Show when field")} bind:value={field.firstRule.field} />
  </label>
  <label class="md:col-span-2">
    <span class="sr-only">{t("Condition")}</span>
    <select class={FIELD} data-field-cond-op bind:value={field.firstRule.operator}>
      {#each OPERATORS as operator (operator)}
        <option value={operator}>{operator}</option>
      {/each}
    </select>
  </label>
  <label class="md:col-span-3">
    <span class="sr-only">{t("Value")}</span>
    <input class={FIELD} data-field-cond-value placeholder={t("Value")} bind:value={field.firstRule.value} />
  </label>
  <ConditionEditor {field} {t} />
  <label class="md:col-span-2">
    <span class="sr-only">{t("Width %")}</span>
    <input
      class={FIELD}
      type="number"
      min="1"
      max="100"
      data-field-width
      placeholder={t("Width %")}
      value={field.width}
      oninput={(event) => (field.width = event.currentTarget.value)}
    />
  </label>
  <label class="md:col-span-4">
    <span class="sr-only">{t("Wrapper class")}</span>
    <input class={FIELD} data-field-wrapper-class placeholder={t("Wrapper class")} bind:value={field.wrapperClass} />
  </label>
  <label class="md:col-span-3">
    <span class="sr-only">{t("Wrapper id")}</span>
    <input class={FIELD} data-field-wrapper-id placeholder={t("Wrapper id")} bind:value={field.wrapperId} />
  </label>
</div>
