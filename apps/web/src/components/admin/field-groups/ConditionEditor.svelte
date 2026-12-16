<script lang="ts">
import { type ConditionRuleState, type FieldRowState, OPERATORS } from "./types"

interface Props {
  field: FieldRowState
  t: (message: string) => string
}

let { field, t }: Props = $props()
const FIELD =
  "h-9 w-full rounded-xs border border-input bg-card px-2 text-admin text-wa-control outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:shadow-wa-focus"
const BUTTON =
  "h-8 rounded-xs border border-wa-control px-2 hover:text-primary focus-visible:shadow-wa-focus"
const REMOVE =
  "h-9 rounded-xs border border-wa-control px-2 hover:text-primary focus-visible:shadow-wa-focus md:col-span-2"

function addRule() {
  field.extraRules.push({ field: "", operator: "==", value: "" })
}

function addGroup() {
  field.groups.push([{ field: "", operator: "==", value: "" }])
}

function removeExtra(rule: ConditionRuleState | null) {
  if (rule) field.extraRules = field.extraRules.filter((item) => item !== rule)
}

function removeRule(group: ConditionRuleState[]) {
  field.groups = field.groups.filter((item) => item !== group)
}

function removeGroupRule(group: ConditionRuleState[], rule: ConditionRuleState) {
  const index = group.indexOf(rule)
  if (index >= 0) group.splice(index, 1)
}
</script>

<div class="flex flex-col gap-2 md:col-span-12" data-cond-editor>
  <div class="flex flex-col gap-2" data-cond-extra>
    {#each field.extraRules as rule (rule)}
      <div class="grid grid-cols-1 gap-2 md:grid-cols-12 md:items-center" data-cond-rule>
        <label class="md:col-span-4">
          <span class="sr-only">{t("Show when field")}</span>
          <input class={FIELD} data-cond-field placeholder={t("Show when field")} bind:value={rule.field} />
        </label>
        <label class="md:col-span-2">
          <span class="sr-only">{t("Condition")}</span>
          <select class={FIELD} data-cond-op bind:value={rule.operator}>
            {#each OPERATORS as operator (operator)}
              <option value={operator}>{operator}</option>
            {/each}
          </select>
        </label>
        <label class="md:col-span-4">
          <span class="sr-only">{t("Value")}</span>
          <input class={FIELD} data-cond-value placeholder={t("Value")} bind:value={rule.value} />
        </label>
        <button
          type="button"
          data-remove-cond-rule
          class={REMOVE}
          onclick={() => removeExtra(rule)}
        >{t("Remove rule")}</button>
      </div>
    {/each}
  </div>
  <div class="flex flex-col gap-2" data-cond-groups>
    {#each field.groups as group (group)}
      <div class="flex flex-col gap-2 border-s-2 border-wa-nav-tab ps-2" data-cond-group>
        <div class="flex flex-col gap-2" data-cond-rules>
          {#each group as rule (rule)}
            <div class="grid grid-cols-1 gap-2 md:grid-cols-12 md:items-center" data-cond-rule>
              <label class="md:col-span-4">
                <span class="sr-only">{t("Show when field")}</span>
                <input class={FIELD} data-cond-field placeholder={t("Show when field")} bind:value={rule.field} />
              </label>
              <label class="md:col-span-2">
                <span class="sr-only">{t("Condition")}</span>
                <select class={FIELD} data-cond-op bind:value={rule.operator}>
                  {#each OPERATORS as operator (operator)}
                    <option value={operator}>{operator}</option>
                  {/each}
                </select>
              </label>
              <label class="md:col-span-4">
                <span class="sr-only">{t("Value")}</span>
                <input class={FIELD} data-cond-value placeholder={t("Value")} bind:value={rule.value} />
              </label>
              <button
                type="button"
                data-remove-cond-rule
                class={REMOVE}
                onclick={() => removeGroupRule(group, rule)}
              >{t("Remove rule")}</button>
            </div>
          {/each}
        </div>
        <div class="flex gap-2">
          <button
            type="button"
            data-add-cond-rule-group
            class={BUTTON}
            onclick={() => group.push({ field: "", operator: "==", value: "" })}
          >{t("+ AND rule")}</button>
          <button
            type="button"
            data-remove-cond-group
            class={BUTTON}
            onclick={() => removeRule(group)}
          >{t("Remove OR group")}</button>
        </div>
      </div>
    {/each}
  </div>
  <div class="flex gap-2">
    <button type="button" data-add-cond-rule class={BUTTON} onclick={addRule}>{t("+ AND rule")}</button>
    <button type="button" data-add-cond-group class={BUTTON} onclick={addGroup}>{t("+ OR group")}</button>
  </div>
</div>
