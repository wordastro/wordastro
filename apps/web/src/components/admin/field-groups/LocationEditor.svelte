<script lang="ts">
import type { LocationRuleState } from "./types"

interface Props {
  groups: LocationRuleState[][]
  locationParams: string[]
  t: (message: string) => string
}

let { groups, locationParams, t }: Props = $props()
const FIELD =
  "h-9 w-full rounded-xs border border-input bg-card px-2 text-admin text-wa-control outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:shadow-wa-focus"
const BUTTON =
  "h-8 rounded-xs border border-wa-control px-2 hover:text-primary focus-visible:shadow-wa-focus"

function newRule(): LocationRuleState {
  return { param: locationParams[0] ?? "", operator: "==", value: "" }
}

function removeGroup(index: number) {
  groups.splice(index, 1)
}

function removeRule(group: LocationRuleState[], index: number) {
  group.splice(index, 1)
}
</script>

<details class="border border-wa-nav-tab p-3" data-location-editor>
  <summary class="cursor-pointer font-medium">{t("Advanced location rules")}</summary>
  <p class="mt-1 text-admin-xs text-muted-foreground">
    {t("Groups are OR; rules inside a group are AND. The quick post type above is added to the first group.")}
  </p>
  <div class="mt-2 flex flex-col gap-2" data-location-groups>
    {#each groups as group, groupIndex (group)}
      <div class="flex flex-col gap-2 border-s-2 border-wa-nav-tab ps-2" data-location-group>
        <div class="flex flex-col gap-2" data-location-rules>
          {#each group as rule, ruleIndex (rule)}
            <div class="grid grid-cols-1 gap-2 md:grid-cols-12 md:items-center" data-location-rule>
              <label class="md:col-span-4">
                <span class="sr-only">{t("Location parameter")}</span>
                <select class={FIELD} data-location-param bind:value={rule.param}>
                  {#each locationParams as param (param)}
                    <option value={param}>{param}</option>
                  {/each}
                </select>
              </label>
              <label class="md:col-span-2">
                <span class="sr-only">{t("Condition")}</span>
                <select class={FIELD} data-location-operator bind:value={rule.operator}>
                  <option value="==">==</option>
                  <option value="!=">!=</option>
                </select>
              </label>
              <label class="md:col-span-4">
                <span class="sr-only">{t("Value")}</span>
                <input class={FIELD} data-location-value placeholder={t("Value")} bind:value={rule.value} />
              </label>
              <button
                type="button"
                data-remove-location-rule
                class="h-9 rounded-xs border border-wa-control px-2 hover:text-primary focus-visible:shadow-wa-focus md:col-span-2"
                onclick={() => removeRule(group, ruleIndex)}
              >{t("Remove rule")}</button>
            </div>
          {/each}
        </div>
        <div class="flex gap-2">
          <button
            type="button"
            data-add-location-rule
            class={BUTTON}
            onclick={() => group.push(newRule())}
          >{t("+ AND rule")}</button>
          <button
            type="button"
            data-remove-location-group
            class={BUTTON}
            onclick={() => removeGroup(groupIndex)}
          >{t("Remove OR group")}</button>
        </div>
      </div>
    {/each}
  </div>
  <button
    type="button"
    data-add-location-group
    class={`mt-2 ${BUTTON}`}
    onclick={() => groups.push([newRule()])}
  >{t("+ OR group")}</button>
</details>
