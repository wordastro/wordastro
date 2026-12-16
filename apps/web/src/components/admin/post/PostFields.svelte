<script lang="ts">
import { createI18n } from "@wa/i18n"
import Checkbox from "@wa/ui/svelte/Checkbox"
import Input from "@wa/ui/svelte/Input"
import Label from "@wa/ui/svelte/Label"
import NativeSelect from "@wa/ui/svelte/NativeSelect"
import PostRow from "./PostRow.svelte"

interface EntryFields {
  slug: string | null
  authorId: string | null
  template: string | null
  postFormat: string | null
  commentStatus: string | null
  parentId: string | null
  menuOrder: number
}
interface Props {
  locale: string
  entry: EntryFields | null
  permalink: string | null
  authors: { id: string; name: string }[] | null
  parents: { id: string; title: string | null }[] | null
  userId: string
  formats: string[] | null
  formatLabels: Record<string, string>
}

let { locale, entry, permalink, authors, parents, userId, formats, formatLabels }: Props = $props()
const { t } = createI18n(locale)
// svelte-ignore state_referenced_locally
let slug = $state(entry?.slug ?? "")
// svelte-ignore state_referenced_locally
let authorId = $state(entry?.authorId ?? userId)
// svelte-ignore state_referenced_locally
let template = $state(entry?.template ?? "")
const initialTemplate = entry?.template ?? ""
// svelte-ignore state_referenced_locally
let open = $state((entry?.commentStatus ?? "open") === "open")
// svelte-ignore state_referenced_locally
let postFormat = $state(entry?.postFormat ?? "standard")
// svelte-ignore state_referenced_locally
let parentId = $state(entry?.parentId ?? "")

const slugDisplay = $derived(slug || t("From the title"))
const authorName = $derived(authors?.find((option) => option.id === authorId)?.name ?? "")
const templateDisplay = $derived(template || t("Default template"))
const discussionDisplay = $derived(open ? t("Open") : t("Closed"))
const formatDisplay = $derived(t(formatLabels[postFormat] ?? postFormat))
const parentName = $derived.by(() => {
  const parent = parents?.find((option) => option.id === parentId)
  return parent ? parent.title || t("(no title)") : t("(no parent)")
})
</script>

<PostRow name="slug" label={t("Slug")} value={slugDisplay} closeLabel={t("Close")}>
  <p>{t("Customize the last part of the Permalink.")}</p>
  <Label for="entry-slug" class="sr-only">{t("Slug")}</Label>
  <Input
    id="entry-slug"
    name="slug"
    value={slug}
    placeholder={t("From the title")}
    data-empty={t("From the title")}
    data-sync="true"
    oninput={(event: Event) => (slug = (event.currentTarget as HTMLInputElement).value)}
  />
  {#if permalink}
    <p class="flex flex-col">
      <span>{t("Permalink:")}</span>
      <a
        href={permalink}
        target="_blank"
        rel="noopener"
        class="break-all text-primary underline"
        data-testid="permalink"
      >
        {permalink}
      </a>
    </p>
  {/if}
</PostRow>

{#if authors}
  <PostRow name="author" label={t("Author")} value={authorName} closeLabel={t("Close")}>
    <Label for="entry-author" class="sr-only">{t("Author")}</Label>
    <NativeSelect
      id="entry-author"
      name="author_id"
      value={authorId}
      onchange={(event: Event) =>
        (authorId = (event.currentTarget as HTMLSelectElement).value)}
    >
      {#each authors as option (option.id)}
        <option value={option.id}>{option.name}</option>
      {/each}
    </NativeSelect>
  </PostRow>
{/if}

<PostRow name="template" label={t("Template")} value={templateDisplay} closeLabel={t("Close")}>
  <Label for="entry-template" class="sr-only">{t("Template")}</Label>
  <NativeSelect
    id="entry-template"
    name="template"
    value={template}
    onchange={(event: Event) =>
      (template = (event.currentTarget as HTMLSelectElement).value)}
  >
    <option value="">{t("Default template")}</option>
    {#if initialTemplate}
      <option value={initialTemplate}>{initialTemplate}</option>
    {/if}
  </NativeSelect>
</PostRow>

<PostRow name="discussion" label={t("Discussion")} value={discussionDisplay} closeLabel={t("Close")}>
  <Checkbox
    id="entry-comments"
    name="comment_status"
    value="open"
    checked={open}
    data-on={t("Open")}
    data-off={t("Closed")}
    data-sync="true"
    onchange={(event: Event) => (open = (event.currentTarget as HTMLInputElement).checked)}
  >
    <span>{t("Allow comments")}</span>
  </Checkbox>
</PostRow>

{#if formats}
  <PostRow name="format" label={t("Format")} value={formatDisplay} closeLabel={t("Close")}>
    <Label for="entry-format" class="sr-only">{t("Format")}</Label>
    <NativeSelect
      id="entry-format"
      name="post_format"
      value={postFormat}
      onchange={(event: Event) =>
        (postFormat = (event.currentTarget as HTMLSelectElement).value)}
    >
      {#each formats as option (option)}
        <option value={option}>{t(formatLabels[option] ?? option)}</option>
      {/each}
    </NativeSelect>
  </PostRow>
{/if}

{#if parents}
  <PostRow name="parent" label={t("Parent")} value={parentName} closeLabel={t("Close")}>
    <Label for="entry-parent">{t("Parent")}</Label>
    <NativeSelect
      id="entry-parent"
      name="parent_id"
      value={parentId}
      onchange={(event: Event) =>
        (parentId = (event.currentTarget as HTMLSelectElement).value)}
    >
      <option value="">{t("(no parent)")}</option>
      {#each parents as option (option.id)}
        <option value={option.id}>{option.title || t("(no title)")}</option>
      {/each}
    </NativeSelect>
    <Label for="entry-order">{t("Order")}</Label>
    <Input id="entry-order" name="menu_order" type="number" value={String(entry?.menuOrder ?? 0)} />
  </PostRow>
{/if}
