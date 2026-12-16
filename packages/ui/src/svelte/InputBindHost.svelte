<script lang="ts">
import Input from "./Input.svelte"

let value = $state("a")
</script>

<Input bind:value />
<p data-testid="bound">{value}</p>
