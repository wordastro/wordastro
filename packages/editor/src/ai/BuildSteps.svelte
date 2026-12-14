<script lang="ts">
// "Generating your site" checklist (docs/09 AIB4/AIB5): done steps with a check, the running
// one as "Making progress…", the last as "Site build complete".

import type { WaI18n } from "@wa/i18n"
import { Check, LoaderCircle } from "@wa/icons/svelte"
import { BUILD_STEPS } from "./texts.ts"

let { t, done = BUILD_STEPS.length + 1 }: { t: WaI18n["t"]; done?: number } = $props()
const steps = [...BUILD_STEPS, "Site build complete"]
</script>

<section class="flex flex-col gap-3" aria-label={t("Generating your site")}>
  <h2 class="text-[15px]">{t("Generating your site")}</h2>
  <ol class="flex flex-col">
    {#each steps.slice(0, done) as step, index}
      <li class="relative flex items-center gap-4 pb-5 last:pb-0">
        {#if index < steps.length - 1 && index < done - 1}
          <span class="absolute start-[8.5px] top-5 h-6 w-px bg-primary" aria-hidden="true"></span>
        {/if}
        <span class="flex size-[18px] items-center justify-center rounded-full bg-primary text-primary-foreground"><Check size={12} strokeWidth={3} /></span>
        <span class="text-[15px]">{index === BUILD_STEPS.length ? t("Site build complete") : t(step)}</span>
      </li>
    {/each}
    {#if done < steps.length}
      <li class="flex items-center gap-4 pt-5 text-white/70">
        <LoaderCircle size={18} class="animate-spin" />
        <span class="text-[15px]">{t("Making progress…")}</span>
      </li>
    {/if}
  </ol>
</section>
