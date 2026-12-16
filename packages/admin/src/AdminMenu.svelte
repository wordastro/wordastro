<script lang="ts">
import type { MenuItem } from "@wa/core"
import { createI18n } from "@wa/i18n"
import {
  ArrowDown,
  FileText,
  Image,
  LayoutDashboard,
  MessageSquare,
  Palette,
  Pin,
  Plug,
  Settings,
  Users,
  Wrench,
} from "@wa/icons/svelte"
import { cn } from "@wa/ui/lib/utils"
import { onMount } from "svelte"
import { prefs, toggleSidebar } from "./stores"

interface Props {
  menu: MenuItem[]
  current: string
  locale: string
}

let { menu, current, locale }: Props = $props()
const { t } = createI18n(locale)
const icons = {
  FileText,
  Image,
  LayoutDashboard,
  MessageSquare,
  Palette,
  Pin,
  Plug,
  Settings,
  Users,
  Wrench,
}
const norm = (path: string) => (path !== "/" ? path.replace(/\/+$/, "") : path)
const matches = (href: string) => {
  const target = norm(href)
  const path = norm(current)
  return target === path || (target !== "/wa-admin" && path.startsWith(`${target}/`))
}
/** The longest matching href wins, so "All Posts" beats a shorter prefix. */
function best(items: MenuItem[]): MenuItem | undefined {
  return items.filter((item) => matches(item.href)).sort((a, b) => b.href.length - a.href.length)[0]
}
const currentTop = $derived(
  menu.find((item) => item.children?.some((child) => matches(child.href))) ?? best(menu),
)
const currentChild = $derived(currentTop?.children ? best(currentTop.children) : undefined)
// svelte-ignore state_referenced_locally
let openId = $state<string | null>(currentTop?.children?.length ? currentTop.id : null)
let collapsed = $state(false)
let root: HTMLElement | undefined

onMount(() => {
  return prefs.subscribe((value) => {
    collapsed = value.sidebarCollapsed === "true"
    const shell = root?.closest("[data-wa-shell]")
    if (shell instanceof HTMLElement) shell.dataset.collapsed = String(collapsed)
  })
})

function onParentClick(event: MouseEvent, item: MenuItem) {
  // In the collapsed icon rail there is no room for a submenu; let the link navigate.
  if (collapsed || event.metaKey || event.ctrlKey || event.shiftKey) return
  if (!item.children || item.children.length === 0) return
  event.preventDefault()
  openId = openId === item.id ? null : item.id
}
</script>

<aside
  id="wa-admin-menu"
  bind:this={root}
  class="w-40 shrink-0 bg-sidebar pt-3 text-sidebar-foreground group-data-[collapsed=true]/shell:w-9"
>
  <nav aria-label={t("Main menu")}>
    <ul class="flex flex-col">
      {#each menu as item (item.id)}
        {@const Icon = icons[item.icon as keyof typeof icons] ?? FileText}
        {@const isCurrent = item === currentTop}
        {@const hasChildren = Boolean(item.children && item.children.length > 0)}
        {@const isOpen = hasChildren && openId === item.id}
        <li>
          <a
            href={item.href}
            aria-current={isCurrent && !currentChild ? "page" : undefined}
            aria-expanded={hasChildren ? String(isOpen) : undefined}
            data-menu-parent={hasChildren ? item.id : undefined}
            data-current={isCurrent ? "true" : undefined}
            title={t(item.label)}
            onclick={(event) => onParentClick(event, item)}
            class={cn(
              "flex min-h-[34px] items-center gap-2 ps-2 pe-2 text-admin-lg text-sidebar-foreground hover:text-sidebar-primary focus-visible:shadow-wa-focus",
              isCurrent &&
                "bg-sidebar-primary text-sidebar-primary-foreground hover:text-sidebar-primary-foreground",
            )}
          >
            <Icon size={20} aria-hidden="true" class="shrink-0" />
            <span class="group-data-[collapsed=true]/shell:sr-only">{t(item.label)}</span>
            {#if item.badge}
              <span
                data-slot="badge"
                class="inline-flex h-4 min-w-4 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent bg-primary px-1 py-0 text-admin-xs font-normal whitespace-nowrap text-primary-foreground transition-[color,box-shadow] group-data-[collapsed=true]/shell:hidden"
              >
                {item.badge}
                <span class="sr-only">
                  {t("{count, plural, one {# item} other {# items}} pending", { count: item.badge })}
                </span>
              </span>
            {/if}
            {#if hasChildren}
              <ArrowDown
                size={16}
                strokeWidth={1.5}
                aria-hidden="true"
                data-menu-chevron={item.id}
                class={cn(
                  "ms-auto shrink-0 group-data-[collapsed=true]/shell:hidden",
                  isCurrent && "rotate-180",
                )}
              />
            {/if}
          </a>
          {#if hasChildren}
            <ul
              data-menu-submenu={item.id}
              hidden={!isOpen}
              class="bg-sidebar-accent py-1.5 group-data-[collapsed=true]/shell:hidden"
            >
              {#each item.children ?? [] as child (child.id)}
                <li>
                  <a
                    href={child.href}
                    aria-current={child === currentChild ? "page" : undefined}
                    class={cn(
                      "block py-[5px] ps-3.5 pe-4 text-admin text-sidebar-accent-foreground hover:text-sidebar-primary focus-visible:shadow-wa-focus",
                      child === currentChild && "font-semibold text-sidebar-foreground",
                    )}
                  >
                    {t(child.label)}
                  </a>
                </li>
              {/each}
            </ul>
          {/if}
        </li>
      {/each}
    </ul>
  </nav>
  <button
    type="button"
    data-wa-collapse
    aria-controls="wa-admin-menu"
    aria-expanded={String(!collapsed)}
    onclick={() => toggleSidebar()}
    class="flex w-full items-center gap-2 px-2 py-2 text-admin text-sidebar-accent-foreground hover:text-sidebar-primary focus-visible:shadow-wa-focus"
  >
    <ArrowDown
      size={20}
      aria-hidden="true"
      class="shrink-0 rotate-90 group-data-[collapsed=true]/shell:-rotate-90"
    />
    <span class="group-data-[collapsed=true]/shell:sr-only">{t("Collapse Menu")}</span>
  </button>
</aside>
