<script lang="ts">
import { onMount } from "svelte"
import { identityVersion } from "./store"

interface Props {
  src?: string
  title: string
}
let { src = "/", title }: Props = $props()
let version = $state(0)

onMount(() => identityVersion.subscribe((next) => (version = next)))
</script>

{#key version}
  <iframe {src} {title} class="h-full w-full bg-card" data-identity-preview></iframe>
{/key}
