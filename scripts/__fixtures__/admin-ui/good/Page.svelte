<script lang="ts">
  import { Button } from "@wa/ui"
  import { Card } from "@bejamas/ui/card"

  let { title } = $props()
</script>

{#each [1, 2] as item}
  <Card class="bg-card text-card-foreground p-[13px] data-[state=open]:bg-muted">
    <a href="#add" class="w-[42rem]">{title} {item}</a>
    <Button variant="primary">Kaydet</Button>
  </Card>
{/each}
