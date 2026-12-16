<script lang="ts">
import Checkbox from "@wa/ui/svelte/Checkbox.svelte"
import { selectAllRows } from "../list-selection"

interface Props {
  table: string
  label: string
  id?: string
}

let { table, label, id = "select-all" }: Props = $props()
let checked = $state(false)

function onChange(event: Event) {
  checked = (event.currentTarget as HTMLInputElement).checked
  selectAllRows(table, checked)
}
</script>

<Checkbox {id} data-select-all="true" checked={checked} {onchange}>
  <span class="sr-only">{label}</span>
</Checkbox>
