<script lang="ts">
import { createI18n } from "@wa/i18n"
import { CloudUpload } from "@wa/icons/svelte"
import Button from "@wa/ui/svelte/Button"
import Label from "@wa/ui/svelte/Label"

interface Props {
  action: string
  locale: string
  maxSizeLabel: string
}

let { action, locale, maxSizeLabel }: Props = $props()
const { t } = createI18n(locale)
let over = $state(false)
let form: HTMLFormElement | undefined
let input: HTMLInputElement | undefined

function onDragOver(event: DragEvent) {
  event.preventDefault()
  over = true
}

function onDragLeave(event: DragEvent) {
  event.preventDefault()
  over = false
}

function onDrop(event: DragEvent) {
  event.preventDefault()
  over = false
  const files = event.dataTransfer?.files
  if (!input || !files || !files.length) return
  input.files = files
  form?.requestSubmit()
}
</script>

<form
  bind:this={form}
  method="post"
  {action}
  enctype="multipart/form-data"
  data-media-drop
  data-over={String(over)}
  class="flex flex-col items-center gap-3 rounded-md border-2 border-dashed border-border bg-card px-6 py-10 text-center data-[over=true]:border-primary"
  ondragover={onDragOver}
  ondragleave={onDragLeave}
  ondrop={onDrop}
>
  <input type="hidden" name="do" value="upload" />
  <CloudUpload size={32} aria-hidden="true" class="text-muted-foreground" />
  <p class="text-admin-lg text-wa-heading">{t("Drop files to upload")}</p>
  <p class="text-admin text-muted-foreground">{t("or")}</p>
  <Label for="media-file" class="text-admin">{t("Select Files")}</Label>
  <input bind:this={input} id="media-file" name="file" type="file" multiple required class="text-admin" />
  <Button type="submit" variant="outline">{t("Upload")}</Button>
  <p class="text-admin text-muted-foreground">{maxSizeLabel}</p>
</form>
