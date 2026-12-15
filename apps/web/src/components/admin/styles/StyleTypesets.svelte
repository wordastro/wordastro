<script lang="ts">
import { setStyleToken } from "./store"

interface Typeset {
  id: string
  heading: string
  body: string
  className: string
}
interface Props {
  typesets: Typeset[]
  initialIndex?: number
}

let { typesets, initialIndex = 0 }: Props = $props()
let chosen = $state(initialIndex)

function syncInput(token: string, value: string) {
  setStyleToken(token, value)
  if (typeof document === "undefined") return
  document.querySelectorAll<HTMLInputElement>(`[data-style-token="${token}"]`).forEach((input) => {
    if (input.value === value) return
    input.value = value
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

function choose(index: number, typeset: Typeset) {
  chosen = index
  syncInput("fontHeading", typeset.heading)
  syncInput("fontBody", typeset.body)
}
</script>

<div class="mt-2 grid grid-cols-3 gap-2" data-typesets>
  {#each typesets as typeset, index (typeset.id)}
    <button
      type="button"
      data-typeset
      data-heading={typeset.heading}
      data-body={typeset.body}
      onclick={() => choose(index, typeset)}
      aria-label={`Typeset ${index + 1}`}
      class:list={[
        "flex h-[52px] items-center justify-center rounded-xs border text-[22px] text-wa-control hover:border-wa-control focus-visible:shadow-wa-focus",
        chosen === index ? "border-wa-control" : "border-wa-nav-tab",
      ]}
    >
      <span class={typeset.className}>Aa</span>
    </button>
  {/each}
</div>
