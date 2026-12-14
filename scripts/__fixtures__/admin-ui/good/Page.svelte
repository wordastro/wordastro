<script lang="ts">
  import { Button } from "@wa/ui"
  import { Card } from "@bejamas/ui/card"

  let { title } = $props()
</script>

{#each [1, 2] as item}
  <Card class="bg-card text-card-foreground p-[13px] data-[state=open]:bg-muted">
    <a href="#add" class="w-[42rem]">{title} {item}</a>
    <Button variant="primary">Kaydet</Button>
    <em class="ms-2 sm:pe-4 text-start border-s rounded-e-md -start-1 mx-2 inset-x-0 whitespace-pre-line">x</em>
    <i class="left-1/2"></i> <!-- admin-ui-allow-physical: centred, same in both directions -->
  </Card>
{/each}
