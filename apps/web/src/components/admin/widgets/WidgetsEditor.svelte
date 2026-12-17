<script lang="ts">
// Appearance → Widgets island (docs/18 §3): toolbar, grey canvas with one collapsible card per
// widget area, left inserter/list panel, right Widget Areas/Block settings and breadcrumb footer.

import Inserter from "@wa/editor/panels/Inserter.svelte"
import ListView from "@wa/editor/panels/ListView.svelte"
import ShortcutsDialog from "@wa/editor/panels/ShortcutsDialog.svelte"
import { createI18n } from "@wa/i18n"
import PreviewDialog from "./PreviewDialog.svelte"
import { setWidgetsContext, WidgetsState } from "./state.svelte.ts"
import type { WidgetAreaData } from "./types"
import WidgetArea from "./WidgetArea.svelte"
import WidgetsSidebar from "./WidgetsSidebar.svelte"
import WidgetTopBar from "./WidgetTopBar.svelte"

interface Props {
  areas: WidgetAreaData[]
  locale: string
}
let { areas, locale }: Props = $props()
// svelte-ignore state_referenced_locally
const { t } = createI18n(locale)
// svelte-ignore state_referenced_locally
const state = new WidgetsState(areas, t)
setWidgetsContext(state)
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="flex min-h-0 flex-1 flex-col bg-card text-wa-control"
  data-widgets-editor
  onkeydown={(event) => state.onkeydown(event)}
>
  <WidgetTopBar
    left={state.left}
    onleft={(panel) => state.toggleLeft(panel)}
    sidebar={state.sidebar}
    onsidebar={() => (state.sidebar = !state.sidebar)}
    dirty={state.dirty}
    saving={state.saving}
    canUndo={state.canUndo}
    canRedo={state.canRedo}
    onundo={() => state.undo()}
    onredo={() => state.redo()}
    onsave={() => void state.save()}
    prefs={state.prefs}
    onshortcuts={() => (state.shortcuts = true)}
  />
  {#if state.notice}
    <div
      role={state.notice.kind === "success" ? "status" : "alert"}
      class="fixed bottom-10 start-4 z-50 flex flex-wrap items-center gap-3 rounded-xs border px-3 py-2 text-admin shadow-md {state.notice.kind === 'success'
        ? 'border-wa-notice-success-border bg-wa-notice-success'
        : 'border-wa-notice-error-border bg-wa-notice-error'}"
    >
      <span>{state.notice.message}</span>
      {#if state.notice.kind === "conflict"}
        <button
          type="button"
          class="h-8 rounded-xs border border-wa-control px-2 font-medium hover:text-primary focus-visible:shadow-wa-focus"
          onclick={() => window.location.reload()}
        >{t("Reload")}</button>
        <button
          type="button"
          class="h-8 rounded-xs bg-primary px-2 font-medium text-primary-foreground hover:bg-wa-primary-hover focus-visible:shadow-wa-focus"
          onclick={() => void state.overwrite()}
        >{t("Overwrite")}</button>
      {/if}
    </div>
  {/if}
  <div class="flex min-h-0 flex-1">
    {#if state.left}
      <aside class="w-[350px] shrink-0 border-e border-wa-nav-tab bg-card">
        {#if state.left === "inserter"}
          <Inserter onpick={(type, attrs) => state.pick(type, attrs)} onclose={() => (state.left = null)} />
        {:else}
          <ListView onclose={() => (state.left = null)} />
        {/if}
      </aside>
    {/if}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      role="region"
      aria-label={t("Widgets and blocks")}
      class="group/canvas min-w-0 flex-1 overflow-y-auto bg-background font-(family-name:--wa-font-body)"
      data-typing={state.typing || undefined}
      data-spotlight={state.prefs.values.spotlight || undefined}
      onmousemove={() => (state.typing = false)}
    >
      <div class="mx-auto flex w-full max-w-[1000px] flex-col gap-4 pt-7 pb-20">
        {#each state.areas as area (area.name)}
          <WidgetArea
            area={area}
            store={area.store}
            expanded={Boolean(state.expanded[area.name])}
            onselectarea={(name) => state.selectArea(name)}
            onselect={(name, key) => state.selectBlock(name, key)}
            onheader={(name) => state.header(name)}
            onopen={(name, at) => state.openInserterFor(name, at ?? null)}
          />
        {/each}
      </div>
    </div>
    <aside
      role="region"
      aria-label={t("Widgets settings")}
      class="w-[281px] shrink-0 border-s border-wa-nav-tab bg-card {state.sidebar ? '' : 'hidden'}"
    >
      <WidgetsSidebar
        tab={state.tab}
        ontab={(value) => (state.tab = value)}
        onclose={() => (state.sidebar = false)}
        onpreview={() => (state.preview = true)}
      />
    </aside>
  </div>
  <nav
    role="region"
    aria-label={t("Widgets footer")}
    class="flex h-[33px] shrink-0 items-center gap-1 border-t border-wa-nav-tab bg-card px-6 text-admin"
  >
    <span>{t("Widgets")}</span>
    {#if state.activeArea}
      <span aria-hidden="true">›</span>
      <span>{t(state.activeArea.label)}</span>
    {/if}
    {#if state.selectedNode}
      <span aria-hidden="true">›</span>
      <span>
        {t(state.activeStore.registry.get(state.selectedNode._type)?.title ?? state.selectedNode._type)}
      </span>
    {/if}
  </nav>
  <ShortcutsDialog bind:open={state.shortcuts} />
  {#if state.preview}
    <PreviewDialog editor={state} onclose={() => (state.preview = false)} />
  {/if}
</div>
