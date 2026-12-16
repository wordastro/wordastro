<script lang="ts">
import type { Field } from "@wa/db"

interface MediaImage {
  id: string
  url: string
  filename: string
  title?: string | null
  alt?: string | null
}

interface Props {
  field: Field
  value: unknown
  visible: boolean
  onchange: (value: unknown) => void
  images: MediaImage[]
  t: (message: string) => string
}

let { field, value, visible, onchange, images, t }: Props = $props()
const FIELD =
  "h-9 w-full rounded-xs border border-input bg-card px-2 text-admin text-wa-control outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:shadow-wa-focus"
const LABEL = "flex flex-col gap-1 text-admin"

function optionList(f: Field): { value: string; label: string }[] {
  const raw =
    (f.validation as { options?: unknown } | null)?.options ??
    (Array.isArray(f.options) ? f.options : undefined)
  if (!Array.isArray(raw)) return []
  return raw.map((option) => {
    if (option && typeof option === "object") {
      const item = option as { value?: unknown; label?: unknown }
      return { value: String(item.value ?? ""), label: String(item.label ?? item.value ?? "") }
    }
    return { value: String(option), label: String(option) }
  })
}

const id = $derived(`field-${field.slug}`)
const label = $derived(field.label || field.slug)
const options = $derived(optionList(field))
const width = $derived.by(() => {
  const wrapper =
    field.wrapper && typeof field.wrapper === "object" ? (field.wrapper as { width?: unknown }) : {}
  return typeof wrapper.width === "number" && wrapper.width >= 1 && wrapper.width <= 100
    ? wrapper.width
    : null
})
const wrapperClasses = $derived.by(() => {
  const wrapper =
    field.wrapper && typeof field.wrapper === "object" ? (field.wrapper as { class?: unknown }) : {}
  return typeof wrapper.class === "string"
    ? wrapper.class
        .split(/\s+/)
        .filter((token) => /^[a-z0-9:_\-/[\]!%.]+$/i.test(token))
        .join(" ")
    : ""
})
const wrapperId = $derived.by(() => {
  const wrapper =
    field.wrapper && typeof field.wrapper === "object" ? (field.wrapper as { id?: unknown }) : {}
  return typeof wrapper.id === "string" && /^[A-Za-z][\w-]{0,63}$/.test(wrapper.id)
    ? wrapper.id
    : undefined
})
const conditionText = $derived(
  field.conditional && field.conditional !== false ? JSON.stringify(field.conditional) : undefined,
)

const text = $derived(value === undefined || value === null ? "" : String(value))
const checkedList = $derived(Array.isArray(value) ? value.map(String) : [])
const checked = $derived(value === true)
const isTextarea = $derived(
  field.type === "textarea" ||
    field.type === "markdown" ||
    field.type === "richText" ||
    field.type === "wysiwyg",
)
const isCheckboxGroup = $derived(field.type === "multiSelect" || field.type === "checkbox")
const isSelect = $derived(
  field.type === "select" || field.type === "radio" || field.type === "buttonGroup",
)
const isImage = $derived(field.type === "image")
const isNumber = $derived(
  field.type === "number" || field.type === "integer" || field.type === "range",
)
const isDate = $derived(field.type === "datePicker" || field.type === "date")
const isDateTime = $derived(field.type === "dateTimePicker" || field.type === "datetime")
const isTime = $derived(field.type === "timePicker" || field.type === "time")
const isColor = $derived(field.type === "colorPicker")
const isJson = $derived(
  field.type === "json" ||
    field.type === "repeater" ||
    field.type === "group" ||
    field.type === "flexibleContent" ||
    field.type === "blocks" ||
    field.type === "object",
)
const inputType = $derived(
  field.type === "email" ? "email" : field.type === "url" || field.type === "link" ? "url" : "text",
)
</script>

<div
  class={`flex flex-col gap-1 basis-full${width ? " md:basis-(--wa-field-width)" : ""}${wrapperClasses ? ` ${wrapperClasses}` : ""}${visible ? "" : " !hidden"}`}
  style:--wa-field-width={width ? `${width}%` : undefined}
  id={wrapperId}
  hidden={!visible}
  data-entry-field={field.slug}
  data-field-slug={field.slug}
  data-condition={conditionText}
>
  {#if field.type === "boolean" || field.type === "trueFalse"}
    <label class="flex items-center gap-2" for={id}>
      <input
        {id}
        type="checkbox"
        name={`field:${field.slug}`}
        value="1"
        checked={checked}
        onchange={(event) => onchange(event.currentTarget.checked)}
      />
      <span>{label}</span>
    </label>
  {:else if isCheckboxGroup}
    <fieldset class="flex flex-col gap-1">
      <legend class="font-medium">{label}</legend>
      {#each options as option (option.value)}
        <label class="flex items-center gap-2">
          <input
            type="checkbox"
            name={`field:${field.slug}`}
            value={option.value}
            checked={checkedList.includes(option.value)}
            onchange={(event) => {
              const next = new Set(checkedList)
              if (event.currentTarget.checked) next.add(option.value)
              else next.delete(option.value)
              onchange([...next])
            }}
          />
          <span>{option.label}</span>
        </label>
      {/each}
    </fieldset>
  {:else}
    <label class={LABEL} for={id}>
      <span>
        {label}
        {#if field.required}<span aria-hidden="true"> *</span>{/if}
      </span>
      {#if isTextarea}
        <textarea
          {id}
          name={`field:${field.slug}`}
          rows={field.type === "textarea" ? 4 : 6}
          class={`${FIELD} h-auto py-2`}
          value={text}
          oninput={(event) => onchange(event.currentTarget.value)}
        ></textarea>
      {:else if isSelect}
        <select
          {id}
          name={`field:${field.slug}`}
          class={FIELD}
          value={text}
          onchange={(event) => onchange(event.currentTarget.value)}
        >
          {#if !field.required}<option value="">{t("— Select —")}</option>{/if}
          {#each options as option (option.value)}
            <option value={option.value}>{option.label}</option>
          {/each}
        </select>
      {:else if isNumber}
        <input
          {id}
          name={`field:${field.slug}`}
          type="number"
          step="any"
          value={text}
          min={typeof (field.validation as { min?: number } | null)?.min === "number" ? (field.validation as { min: number }).min : undefined}
          max={typeof (field.validation as { max?: number } | null)?.max === "number" ? (field.validation as { max: number }).max : undefined}
          class={FIELD}
          oninput={(event) => onchange(event.currentTarget.value)}
        />
      {:else if isDate}
        <input
          {id}
          name={`field:${field.slug}`}
          type="date"
          value={text.slice(0, 10)}
          class={FIELD}
          oninput={(event) => onchange(event.currentTarget.value)}
        />
      {:else if isDateTime}
        <input
          {id}
          name={`field:${field.slug}`}
          type="datetime-local"
          value={text.slice(0, 16)}
          class={FIELD}
          oninput={(event) => onchange(event.currentTarget.value)}
        />
      {:else if isTime}
        <input
          {id}
          name={`field:${field.slug}`}
          type="time"
          value={text}
          class={FIELD}
          oninput={(event) => onchange(event.currentTarget.value)}
        />
      {:else if isColor}
        <input
          {id}
          name={`field:${field.slug}`}
          type="color"
          value={text}
          class={`${FIELD} w-16 p-1`}
          oninput={(event) => onchange(event.currentTarget.value)}
        />
      {:else if isImage}
        <select
          {id}
          name={`field:${field.slug}`}
          class={FIELD}
          value={text}
          onchange={(event) => onchange(event.currentTarget.value)}
        >
          <option value="">{t("— Select —")}</option>
          {#each images as image (image.id)}
            <option value={image.id}>{image.title || image.filename}</option>
          {/each}
        </select>
      {:else if isJson}
        <textarea
          {id}
          name={`field:${field.slug}`}
          rows={4}
          spellcheck="false"
          class={`${FIELD} h-auto py-2 font-mono`}
          value={text}
          oninput={(event) => onchange(event.currentTarget.value)}
        ></textarea>
      {:else}
        <input
          {id}
          name={`field:${field.slug}`}
          type={inputType}
          value={text}
          class={FIELD}
          oninput={(event) => onchange(event.currentTarget.value)}
        />
      {/if}
    </label>
  {/if}
  {#if field.instructions}
    <p class="text-admin-xs text-wa-table-cell">{field.instructions}</p>
  {/if}
</div>
