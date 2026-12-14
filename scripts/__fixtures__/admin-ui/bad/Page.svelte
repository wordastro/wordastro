<script lang="ts">
  import { Dialog } from "bits-ui"
  import { Button } from "flowbite-svelte"
  const Modal = import("@skeletonlabs/skeleton")
  const accent = "#ff0055"
</script>

<div class="bg-[#1e293b] text-[rgb(10,20,30)] p-4">
  <p style="color: red">Merhaba</p>
  <span style:color={accent} class="border-[color:var(--x)]">rgba(0, 0, 0, 0.5)</span>
  <em class="ml-2 sm:pr-4 text-left border-l rounded-r-md -left-1 pl-2!">x</em>
</div>

<style>
  p { margin: 0; }
</style>
