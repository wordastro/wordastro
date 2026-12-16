<script lang="ts">
// Field group editor form (docs/11 custom fields): title, location, active, order and a dynamic
// field table (label, name, type, required, options, instructions) posted as JSON.
import { createI18n } from "@wa/i18n"
import FieldRow from "./FieldRow.svelte"
import LocationEditor from "./LocationEditor.svelte"
import {
  emptyFieldRow,
  type FieldGroupValuesInput,
  type FieldRowState,
  fieldRowFromInput,
  type LocationRuleState,
  serializeFields,
  serializeLocation,
} from "./types"

interface Props {
  locale: string
  notice: { kind: "success" | "error"; message: string } | null
  values: FieldGroupValuesInput
  errors: Record<string, string>
  collections: { slug: string; label: string }[]
  types: string[]
  locationParams: string[]
}

let { locale, notice, values, errors, collections, types, locationParams }: Props = $props()
const { t } = createI18n(locale)
const FIELD =
  "h-9 w-full rounded-xs border border-input bg-card px-2 text-admin text-wa-control outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:shadow-wa-focus"
const LABEL = "flex flex-col gap-1 text-admin"

let nextUid = 1
const takeUid = () => nextUid++
// svelte-ignore state_referenced_locally
let fields = $state<FieldRowState[]>(
  values.fields.map((field) => fieldRowFromInput(field, takeUid(), types[0] ?? "text")),
)
// svelte-ignore state_referenced_locally
let location = $state<LocationRuleState[][]>(
  values.location.map((group) =>
    group.map((rule) => ({ param: rule.param, operator: rule.operator, value: rule.value })),
  ),
)
const fieldsJson = $derived(JSON.stringify(serializeFields(fields)))
const locationJson = $derived(JSON.stringify(serializeLocation(location)))
let postType = $state(values.postType)

function addField() {
  fields.push(emptyFieldRow(takeUid(), types[0] ?? "text"))
}

function removeField(uid: number) {
  fields = fields.filter((field) => field.uid !== uid)
}
</script>

<form method="post" data-field-group-form class="flex max-w-5xl flex-col gap-4 text-admin">
  {#if notice}
    <p
      role="status"
      class={`w-fit rounded-xs border px-3 py-2 ${notice.kind === "error" ? "border-wa-notice-error-border bg-wa-notice-error text-destructive" : "border-wa-notice-success-border bg-wa-notice-success"}`}
    >{t(notice.message)}</p>
  {/if}
  <label class={LABEL}>
    <span class="font-medium">{t("Field Group Title")} *</span>
    <input class={FIELD} name="title" value={values.title} required maxlength="200" />
    {#if errors.title}
      <span role="alert" class="text-destructive">{t(errors.title)}</span>
    {/if}
  </label>
  <div class="grid gap-3 md:grid-cols-3">
    <label class={LABEL}>
      <span>{t("Location: Post Type")}</span>
      <select class={FIELD} name="post_type" bind:value={postType}>
        <option value="">{t("— No location —")}</option>
        {#each collections as collection (collection.slug)}
          <option value={collection.slug}>{collection.label} ({collection.slug})</option>
        {/each}
      </select>
    </label>
    <label class={LABEL}>
      <span>{t("Order No.")}</span>
      <input class={FIELD} type="number" name="menu_order" min="0" value={String(values.menuOrder)} />
    </label>
    <label class="flex items-center gap-2 self-end pb-2">
      <input type="checkbox" name="active" value="1" checked={values.active} />
      <span>{t("Active")}</span>
    </label>
  </div>

  <LocationEditor groups={location} {locationParams} {t} />
  <input type="hidden" name="location" data-location-json value={locationJson} />

  <section class="flex flex-col gap-2">
    <div class="flex items-center justify-between">
      <h2 class="font-semibold">{t("Fields")}</h2>
      <button
        type="button"
        data-add-field
        class="h-8 rounded-xs border border-wa-control px-3 font-medium hover:text-primary focus-visible:shadow-wa-focus"
        onclick={addField}
      >{t("+ Add Field")}</button>
    </div>
    <div data-field-rows class="flex flex-col">
      {#each fields as field (field.uid)}
        <FieldRow {field} {types} {t} onremove={() => removeField(field.uid)} />
      {/each}
    </div>
    <input type="hidden" name="fields" data-fields-json value={fieldsJson} />
  </section>

  <div class="flex items-center gap-2">
    <button
      type="submit"
      class="h-9 rounded-xs bg-primary px-3 font-medium text-primary-foreground hover:bg-wa-primary-hover focus-visible:shadow-wa-focus"
    >{t("Save Changes")}</button>
    <a href="/wa-admin/custom-fields/field-groups" class="text-primary underline hover:no-underline">{t("Cancel")}</a>
  </div>
</form>
