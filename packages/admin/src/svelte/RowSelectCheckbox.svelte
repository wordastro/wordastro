<script lang="ts">
import Checkbox from "@wa/ui/svelte/Checkbox.svelte"
import { listSelection } from "../list-selection"

interface Props {
  table: string
  id: string
  value: string
  label: string
  name?: string
}

let { table, id, value, label, name = "ids" }: Props = $props()
let checked = $state(false)

$effect(() => {
  return listSelection.subscribe((signal) => {
    if (signal && signal.table === table) checked = signal.checked
  })
})

function onChange(event: Event) {
  checked = (event.currentTarget as HTMLInputElement).checked
}
</script>

<Checkbox {id} {name} {value} data-row-select="true" checked={checked} onchange={onChange}>
  <span class="sr-only">{label}</span>
</Checkbox>
