<script lang="ts">
import { createI18n } from "@wa/i18n"
import Button from "@wa/ui/svelte/Button"
import Label from "@wa/ui/svelte/Label"

interface Props {
  locale: string
  url: string
}

let { locale, url }: Props = $props()
const { t } = createI18n(locale)
let status = $state("")
let input = $state<HTMLInputElement | undefined>()

async function copy() {
  try {
    await navigator.clipboard.writeText(url)
    status = t("Copied!")
  } catch {
    input?.select()
    status = t("Press Ctrl+C to copy.")
  }
}
</script>

<div class="flex flex-col gap-1">
  <Label for="media-url">{t("File URL")}</Label>
  <div class="flex gap-1">
    <input
      bind:this={input}
      id="media-url"
      value={url}
      readonly
      data-slot="input"
      data-size="default"
      class="w-full min-w-0 flex-1 rounded-md border border-input bg-card text-admin-lg leading-wa-normal text-wa-control shadow-wa-none transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-transparent focus-visible:shadow-wa-focus disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 file:inline-flex file:border-0 file:bg-transparent file:text-admin-lg file:font-medium data-[size=default]:h-10 data-[size=default]:px-3"
    />
    <Button
      type="button"
      variant="outline"
      size="sm"
      data-copy-url
      data-copied={t("Copied!")}
      data-failed={t("Press Ctrl+C to copy.")}
      onclick={copy}
    >
      {t("Copy URL to clipboard")}
    </Button>
  </div>
  <span data-copy-status role="status" class="text-admin text-muted-foreground">{status}</span>
</div>
