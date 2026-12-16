<script lang="ts">
import { createI18n } from "@wa/i18n"
import Button from "@wa/ui/svelte/Button"
import FieldDescription from "@wa/ui/svelte/FieldDescription"
import Input from "@wa/ui/svelte/Input"
import Label from "@wa/ui/svelte/Label"

interface Props {
  locale: string
  error?: string
}

let { locale, error }: Props = $props()
const { t } = createI18n(locale)
let password = $state("")
let type = $state<"password" | "text">("password")

function generate() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*"
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  password = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("")
  type = "text"
}
</script>

<div class="flex flex-col sm:flex-row">
  <div class="w-[210px] shrink-0 py-4 pe-2.5">
    <Label for="pass1">{t("Password")}</Label>
  </div>
  <div class="flex flex-col gap-1 px-2.5 py-3 text-admin-lg">
    <div class="flex gap-1.5">
      <Input
        id="pass1"
        name="pass1"
        {type}
        value={password}
        required
        maxlength={128}
        autocomplete="new-password"
        aria-invalid={error ? "true" : undefined}
        class="w-[350px] max-w-full"
        oninput={(event) => (password = (event.currentTarget as HTMLInputElement).value)}
      />
      <Button type="button" variant="outline" data-generate-password onclick={generate}>
        {t("Generate password")}
      </Button>
    </div>
    <FieldDescription class={error ? "text-destructive" : undefined}>
      {t(
        error ??
          "At least 8 characters; under 16 characters, mix upper case, lower case, digits and symbols.",
      )}
    </FieldDescription>
  </div>
</div>
