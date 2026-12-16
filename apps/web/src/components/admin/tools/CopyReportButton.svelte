<script lang="ts">
import { createI18n } from "@wa/i18n"
import Button from "@wa/ui/svelte/Button"

interface Props {
  locale: string
  report: string
}

let { locale, report }: Props = $props()
const { t } = createI18n(locale)
let status = $state("")

async function copy() {
  try {
    await navigator.clipboard.writeText(report)
    status = t("Copied.")
  } catch {
    status = t("Copy failed; select the table text instead.")
  }
}
</script>

<div>
  <Button
    type="button"
    variant="outline"
    data-copy-report
    data-report={report}
    data-copied={t("Copied.")}
    data-failed={t("Copy failed; select the table text instead.")}
    onclick={copy}
  >
    {t("Copy report")}
  </Button>
  <span class="ms-2 text-admin text-muted-foreground" data-copy-status role="status">{status}</span>
</div>
