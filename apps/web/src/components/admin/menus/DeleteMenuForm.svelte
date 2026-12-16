<script lang="ts">
import { createI18n } from "@wa/i18n"

interface Props {
  action: string
  locale: string
}

let { action, locale }: Props = $props()
const { t } = createI18n(locale)

function onSubmit(event: SubmitEvent) {
  if (!window.confirm(t("You are about to permanently delete this menu."))) event.preventDefault()
}
</script>

<form id="delete-menu" method="post" {action} onsubmit={onSubmit}>
  <input type="hidden" name="do" value="delete" />
</form>
