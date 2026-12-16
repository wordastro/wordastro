<script lang="ts">
import { createI18n } from "@wa/i18n"
import Checkbox from "@wa/ui/svelte/Checkbox"
import Input from "@wa/ui/svelte/Input"
import Label from "@wa/ui/svelte/Label"
import PostRow from "./PostRow.svelte"

interface Props {
  locale: string
  initialStatus: string
  canPublish: boolean
  initialHasPassword: boolean
}

let { locale, initialStatus, canPublish, initialHasPassword }: Props = $props()
const { t } = createI18n(locale)
const statuses = [
  { value: "draft", label: "Draft", help: "Not ready to publish." },
  { value: "pending", label: "Pending", help: "Waiting for review before publishing." },
  ...(canPublish || initialStatus === "private"
    ? [{ value: "private", label: "Private", help: "Only visible to site admins and editors." }]
    : []),
  ...(initialStatus === "published"
    ? [{ value: "published", label: "Published", help: "Visible to everyone." }]
    : []),
]
// svelte-ignore state_referenced_locally
let status = $state(initialStatus)
const current = $derived(statuses.find((option) => option.value === status) ?? statuses[0])
// svelte-ignore state_referenced_locally
let protect = $state(initialHasPassword)
let clearPassword = $state(false)
let password = $state("")
</script>

<PostRow
  name="status"
  label={t("Status")}
  value={t(current?.label ?? "Draft")}
  title={t("Status & visibility")}
  closeLabel={t("Close")}
>
  <fieldset class="flex flex-col gap-2.5 leading-5">
    <legend class="sr-only">{t("Status")}</legend>
    {#each statuses as option (option.value)}
      <label class="grid cursor-pointer grid-cols-[16px_minmax(0,1fr)] gap-x-2">
        <input
          type="radio"
          name="status"
          value={option.value}
          checked={option.value === status}
          data-sync="true"
          data-show={t(option.label)}
          aria-describedby={`status-${option.value}-help`}
          onchange={() => (status = option.value)}
          class="mt-0.5 size-4 accent-primary"
        />
        <span>{t(option.label)}</span>
        <span id={`status-${option.value}-help`} class="col-start-2 text-wa-table-cell">
          {t(option.help)}
        </span>
      </label>
    {/each}
  </fieldset>
  <div class="flex flex-col gap-4 border-t border-wa-nav-tab pt-4 leading-5 has-[[data-protect]:not(:checked)]:[&>[data-password]]:hidden">
    <div class="flex flex-col">
      <Checkbox
        id="entry-protect"
        name=""
        data-protect="true"
        checked={protect}
        aria-describedby="entry-protect-help"
        onchange={(event: Event) => {
          protect = (event.currentTarget as HTMLInputElement).checked
          clearPassword = !protect
        }}
      >
        <span>{t("Password protected")}</span>
      </Checkbox>
      <span id="entry-protect-help" class="ms-6 text-wa-table-cell">
        {t("Only visible to those who know the password.")}
      </span>
    </div>
    <div data-password class="flex flex-col gap-1">
      <Label for="entry-password">{t("Password")}</Label>
      <Input
        id="entry-password"
        name="password"
        type="password"
        autocomplete="new-password"
        disabled={!protect}
        value={password}
        placeholder={protect ? t("Unchanged") : t("Not protected")}
        size="sm"
        oninput={(event: Event) =>
          (password = (event.currentTarget as HTMLInputElement).value)}
      />
      {#if initialHasPassword}
        <Checkbox
          id="entry-clear-password"
          name="clear_password"
          value="1"
          checked={clearPassword}
          onchange={(event: Event) =>
            (clearPassword = (event.currentTarget as HTMLInputElement).checked)}
        >
          <span>{t("Remove password")}</span>
        </Checkbox>
      {/if}
    </div>
  </div>
</PostRow>
