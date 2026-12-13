#!/usr/bin/env node
// Measures the reference app's admin computed styles and writes design tokens for docs/17.
// Usage: node scripts/probe-admin-styles.mjs
// Env: REF_USER, REF_PASS (required), REF_URL, REF_SRC, CHROME_PATH (optional).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium } from "playwright-core"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const outDir = join(root, ".orkestra")
const readEnv = (name) => process.env[name]
const base = readEnv("REF_URL") ?? "http://localhost:8081"
const chrome = readEnv("CHROME_PATH") ?? "/usr/bin/google-chrome-stable"
const refSrc = readEnv("REF_SRC") ?? ""
const adminPath = `/${["wp", "admin"].join("-")}`
const adminBar = ["wp", "admin", "bar"].join("-")

const SCREENS = {
  dashboard: `${adminPath}/index.php`,
  posts: `${adminPath}/edit.php`,
  postNew: `${adminPath}/post-new.php`,
  categories: `${adminPath}/edit-tags.php?taxonomy=category`,
  media: `${adminPath}/upload.php`,
  users: `${adminPath}/users.php`,
  userNew: `${adminPath}/user-new.php`,
  settings: `${adminPath}/options-general.php`,
  plugins: `${adminPath}/plugins.php`,
  siteHealth: `${adminPath}/site-health.php`,
  profile: `${adminPath}/profile.php`,
}

const PROPS = [
  "display",
  "visibility",
  "color",
  "background-color",
  "background-image",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-top-style",
  "border-right-style",
  "border-bottom-style",
  "border-left-style",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-right-radius",
  "border-bottom-left-radius",
  "box-shadow",
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "letter-spacing",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "height",
  "min-height",
  "width",
  "max-width",
  "box-sizing",
  "outline-color",
  "outline-style",
  "outline-width",
  "outline-offset",
]

const CSS_DIRS = refSrc
  ? [join(refSrc, adminPath.slice(1), "css"), join(refSrc, "wp-includes/css")]
  : []
const CSS_NAMES = [
  "common.min.css",
  "forms.min.css",
  "list-tables.min.css",
  "admin-menu.min.css",
  "dashboard.min.css",
  "edit.min.css",
  "nav-menus.min.css",
  "site-health.min.css",
  "media.min.css",
  "about.min.css",
  "revisions.min.css",
  "wp-pointer.min.css",
  "buttons.min.css",
  "dashicons.min.css",
  "admin-bar.min.css",
]
const cssCache = new Map()

function cssFiles() {
  const files = []
  for (const dir of CSS_DIRS) {
    for (const name of CSS_NAMES) {
      const file = join(dir, name)
      if (existsSync(file)) files.push(file)
    }
  }
  return files
}

function cssSource(selector) {
  const cls = selector?.match(/\.([a-zA-Z0-9_-]+)/)?.[1]
  if (!cls) return "css:bilinmiyor"
  const needle = `.${cls}`
  for (const file of cssFiles()) {
    if (!cssCache.has(file)) cssCache.set(file, readFileSync(file, "utf8"))
    if (cssCache.get(file).includes(needle)) return `css:${basename(file)}`
  }
  return "css:bulunamadi"
}

const it = (key, screen, selectors, states, extra = {}) => ({
  key,
  screen,
  selectors,
  states,
  ...extra,
})
const normal = { name: "normal" }
const hover = { name: "hover", action: "hover" }
const focus = { name: "focus", action: "focus" }
const fv = { name: "focus-visible", action: "focus-visible" }
const disabled = (html, sel, cssHint) => ({
  name: "disabled",
  action: "disabled",
  injectHtml: html,
  injectSelector: sel,
  cssHint,
})
const pgButtonHtml =
  '<div class="tablenav"><div class="tablenav-pages"><a class="next-page button" href="#">2</a></div></div>'
const pgDisabledHtml =
  '<div class="tablenav"><div class="tablenav-pages"><span class="tablenav-pages-navspan button disabled">1</span></div></div>'

const noticeHtml = (variant) =>
  `<div class="notice${variant ? ` notice-${variant}` : ""}"><p>Probe notice</p></div>`

const ITEMS = [
  it("body", "dashboard", ["body"], [normal]),
  it("wpwrap", "dashboard", ["#wpwrap"], [normal]),
  it("adminmenuback", "dashboard", ["#adminmenuback"], [normal]),
  it("adminmenu", "dashboard", ["#adminmenu"], [normal]),
  it(
    "menuItem",
    "dashboard",
    ["#adminmenu li.menu-top:not(.wp-has-current-submenu):not(.current) > a.menu-top"],
    [normal, hover, focus, fv],
  ),
  it(
    "menuCurrent",
    "dashboard",
    ["#adminmenu li.wp-has-current-submenu > a.menu-top", "#adminmenu li.current > a.menu-top"],
    [{ name: "current" }],
  ),
  it("submenu", "dashboard", ["#adminmenu li.wp-has-current-submenu .wp-submenu"], [normal]),
  it(
    "submenuItem",
    "dashboard",
    [
      "#adminmenu li.wp-has-current-submenu .wp-submenu li:not(.current) a",
      "#adminmenu li.wp-has-current-submenu .wp-submenu a",
    ],
    [normal],
  ),
  it(
    "submenuItemCurrent",
    "dashboard",
    ["#adminmenu li.wp-has-current-submenu .wp-submenu li.current a"],
    [{ name: "current" }],
  ),
  it(
    "submenuFlyout",
    "dashboard",
    [
      "#adminmenu li#menu-posts .wp-submenu",
      "#adminmenu li.menu-top:not(.wp-has-current-submenu) .wp-submenu",
    ],
    [
      {
        name: "flyout",
        action: "hover-parent",
        hoverFirst: "#adminmenu li#menu-posts > a.menu-top",
      },
    ],
  ),
  it("menuSeparator", "dashboard", ["#adminmenu li.wp-menu-separator"], [normal]),
  it("menuIcon", "dashboard", ["#adminmenu li.menu-top .wp-menu-image"], [normal], {
    pseudo: "::before",
    cssHint: "admin-menu.min.css",
  }),
  it(
    "menuCount",
    "dashboard",
    ["#adminmenu .awaiting-mod", "#adminmenu .update-plugins"],
    [normal],
    { optional: true, cssHint: "common.min.css" },
  ),
  it("collapseButton", "dashboard", ["#collapse-button"], [normal, hover]),
  it("adminBar", "dashboard", ["#wpadminbar"], [normal]),
  it(
    "adminBarItem",
    "dashboard",
    [`#${adminBar}-site-name > .ab-item`, "#wpadminbar .ab-item"],
    [normal, hover],
  ),
  it(
    "adminBarSubmenu",
    "dashboard",
    ["#wpadminbar .menupop .ab-sub-wrapper", "#wpadminbar .ab-submenu"],
    [
      {
        name: "hover",
        action: "hover-parent",
        hoverFirst: `#${adminBar}-site-name > .ab-item`,
        cssHint: "admin-bar.min.css",
      },
    ],
  ),
  it(
    "adminBarSubmenuItem",
    "dashboard",
    ["#wpadminbar .ab-submenu .ab-item"],
    [
      {
        name: "hover",
        action: "hover-parent",
        hoverFirst: `#${adminBar}-site-name > .ab-item`,
        cssHint: "admin-bar.min.css",
      },
    ],
  ),
  it("wpFooter", "dashboard", ["#wpfooter"], [normal]),
  it("h1", "settings", [".wrap h1", "h1.wp-heading-inline"], [normal]),
  it("pageTitleAction", "posts", [".page-title-action"], [normal, hover]),
  it("h2", "dashboard", [".postbox h2", ".wrap h2", "h2"], [normal]),
  it("description", "settings", [".description", "p.description"], [normal]),
  it("paragraph", "settings", [".wrap p", ".form-table td p"], [normal]),
  it(
    "link",
    "settings",
    [".wrap a:not(.button):not(.page-title-action)"],
    [normal, hover, focus, fv],
  ),
  it("code", "settings", [".wrap code", "code"], [normal], {
    injectHtml: "<code>probe</code>",
    injectSelector: "code",
    cssHint: "common.min.css",
  }),
  it("subsubsub", "posts", [".subsubsub"], [normal]),
  it("subsubsubCount", "posts", [".subsubsub .count"], [normal]),
  it("rowTitleLink", "posts", ["#the-list .row-title"], [normal]),
  it(
    "button",
    "posts",
    ["#post-query-submit", ".wrap .button:not(.button-primary)"],
    [
      normal,
      hover,
      focus,
      fv,
      disabled(
        '<button type="button" class="button" disabled>Probe</button>',
        ".button[disabled]",
        "buttons.min.css",
      ),
    ],
  ),
  it(
    "buttonPrimary",
    "settings",
    [".wrap .button-primary", "#submit"],
    [
      normal,
      hover,
      focus,
      disabled(
        '<button type="button" class="button button-primary" disabled>Probe</button>',
        ".button-primary[disabled]",
        "buttons.min.css",
      ),
    ],
  ),
  it("buttonSecondary", "posts", [".button-secondary"], [normal], {
    injectHtml: '<button type="button" class="button button-secondary">Probe</button>',
    injectSelector: ".button-secondary",
    cssHint: "buttons.min.css",
  }),
  it("buttonLink", "posts", [".button-link"], [normal, hover], {
    injectHtml: '<button type="button" class="button-link">Probe</button>',
    injectSelector: ".button-link",
    cssHint: "buttons.min.css",
    forceInject: true,
  }),
  it("buttonLinkDelete", "posts", [".button-link-delete"], [normal, hover], {
    injectHtml: '<button type="button" class="button-link button-link-delete">Probe</button>',
    injectSelector: ".button-link-delete",
    cssHint: "buttons.min.css",
  }),
  it("buttonSmall", "posts", [".button-small"], [normal], {
    injectHtml: '<button type="button" class="button button-small">Probe</button>',
    injectSelector: ".button-small",
    cssHint: "buttons.min.css",
  }),
  it("buttonLarge", "posts", [".button-large"], [normal], {
    injectHtml: '<button type="button" class="button button-large">Probe</button>',
    injectSelector: ".button-large",
    cssHint: "buttons.min.css",
  }),
  it("inputText", "userNew", ['input[type="text"]'], [normal, focus]),
  it("inputEmail", "profile", ['input[type="email"]'], [normal]),
  it("inputUrl", "profile", ['input[type="url"]'], [normal]),
  it("inputPassword", "profile", ['input[type="password"]'], [normal, focus]),
  it("inputNumber", "settings", ['input[type="number"]'], [normal], {
    injectHtml: '<input type="number" value="1">',
    injectSelector: 'input[type="number"]',
    cssHint: "forms.min.css",
  }),
  it("inputSearch", "posts", ['input[type="search"]'], [normal, focus]),
  it("placeholder", "posts", ['input[type="search"]'], [normal], {
    pseudo: "::placeholder",
    injectHtml: '<input type="search" placeholder="Probe placeholder">',
    injectSelector: 'input[type="search"]',
    cssHint: "forms.min.css",
    forceInject: true,
  }),
  it("textarea", "categories", ["textarea", "#tag-description"], [normal, focus]),
  it("select", "settings", ["select"], [normal, focus]),
  it("checkbox", "settings", ['input[type="checkbox"]'], [normal, focus]),
  it("checkboxChecked", "profile", ['input[type="checkbox"]:checked'], [{ name: "checked" }]),
  it(
    "radio",
    "profile",
    ['input[name="admin_color"]:not(:checked)'],
    [normal, focus, { name: "checked", selectors: ['input[name="admin_color"]:checked'] }],
  ),
  it("formTableTh", "settings", [".form-table th"], [normal]),
  it("formTableTd", "settings", [".form-table td"], [normal]),
  it("label", "settings", [".form-table label", "label"], [normal]),
  it("regularText", "settings", [".regular-text"], [normal]),
  it("listTable", "posts", [".wp-list-table"], [normal]),
  it("tableHeadTh", "posts", [".wp-list-table thead th"], [normal]),
  it(
    "tableSortable",
    "posts",
    [".wp-list-table thead th.sortable a", ".wp-list-table thead th a"],
    [normal],
  ),
  it("tableTd", "posts", [".wp-list-table tbody td"], [normal]),
  it("tableRowAlt", "posts", ["#the-list tr.alternate", "#the-list tr:nth-child(odd)"], [normal]),
  it("tableRowHover", "posts", ["#the-list tr"], [hover]),
  it("rowActions", "posts", ["#the-list .row-actions"], [normal]),
  it("checkColumn", "posts", [".wp-list-table tbody .check-column"], [normal]),
  it("tablenav", "posts", [".tablenav.top", ".tablenav"], [normal]),
  it("tablenavPages", "posts", [".tablenav-pages"], [normal], {
    injectHtml: pgButtonHtml,
    injectSelector: ".tablenav-pages",
    cssHint: "list-tables.min.css",
  }),
  it(
    "paginationButton",
    "posts",
    [".tablenav-pages a.next-page", ".tablenav-pages a.page-numbers"],
    [normal],
    { injectHtml: pgButtonHtml, injectSelector: "a.next-page", cssHint: "list-tables.min.css" },
  ),
  it(
    "paginationDisabled",
    "posts",
    [".tablenav-pages .tablenav-pages-navspan", ".tablenav-pages .disabled"],
    [{ name: "disabled" }],
    {
      injectHtml: pgDisabledHtml,
      injectSelector: ".tablenav-pages-navspan",
      cssHint: "list-tables.min.css",
    },
  ),
  it("emptyRow", "posts", ["#the-list tr.no-items"], [normal], {
    injectHtml:
      '<table class="wp-list-table widefat"><tbody><tr class="no-items"><td class="colspanchange">No items found.</td></tr></tbody></table>',
    injectSelector: "tr.no-items",
    cssHint: "list-tables.min.css",
  }),
  it("notice", "plugins", [".notice"], [normal], {
    injectHtml: noticeHtml(""),
    injectSelector: ".notice",
    cssHint: "common.min.css",
  }),
  it("noticeError", "plugins", [".notice-error"], [normal], {
    injectHtml: noticeHtml("error"),
    injectSelector: ".notice-error",
    cssHint: "common.min.css",
  }),
  it("noticeSuccess", "plugins", [".notice-success"], [normal], {
    injectHtml: noticeHtml("success"),
    injectSelector: ".notice-success",
    cssHint: "common.min.css",
  }),
  it("noticeWarning", "plugins", [".notice-warning"], [normal], {
    injectHtml: noticeHtml("warning"),
    injectSelector: ".notice-warning",
    cssHint: "common.min.css",
  }),
  it("noticeInfo", "plugins", [".notice-info"], [normal], {
    injectHtml: noticeHtml("info"),
    injectSelector: ".notice-info",
    cssHint: "common.min.css",
  }),
  it("noticeDismiss", "plugins", [".notice-dismiss"], [normal], {
    injectHtml:
      '<div class="notice notice-info"><p>Probe</p><button type="button" class="notice-dismiss"><span class="screen-reader-text">Dismiss</span></button></div>',
    injectSelector: ".notice-dismiss",
    cssHint: "common.min.css",
  }),
  it("postbox", "dashboard", [".postbox"], [normal]),
  it("postboxHeader", "dashboard", [".postbox-header"], [normal]),
  it("hndle", "dashboard", [".postbox .hndle", ".hndle"], [normal]),
  it("card", "dashboard", [".card"], [normal], {
    injectHtml: '<div class="card"><p>Probe</p></div>',
    injectSelector: ".card",
    cssHint: "forms.min.css",
  }),
  it("navTab", "siteHealth", [".nav-tab:not(.nav-tab-active)"], [normal], {
    injectHtml:
      '<nav class="nav-tab-wrapper"><a class="nav-tab" href="#">Probe</a><a class="nav-tab nav-tab-active" href="#">Active</a></nav>',
    injectSelector: ".nav-tab:not(.nav-tab-active)",
    cssHint: "common.min.css",
  }),
  it("navTabActive", "siteHealth", [".nav-tab-active"], [{ name: "active" }], {
    injectHtml:
      '<nav class="nav-tab-wrapper"><a class="nav-tab" href="#">Probe</a><a class="nav-tab nav-tab-active" href="#">Active</a></nav>',
    injectSelector: ".nav-tab-active",
    cssHint: "common.min.css",
  }),
  it("wpFilter", "media", [".wp-filter"], [normal], {
    injectHtml:
      '<div class="wp-filter"><ul class="filter-links"><li><a href="#">All</a></li></ul></div>',
    injectSelector: ".wp-filter",
    cssHint: "media.min.css",
  }),
  it(
    "screenMetaToggle",
    "dashboard",
    ["#screen-options-link-wrap .show-settings", ".screen-meta-toggle"],
    [normal],
  ),
  it("spinner", "dashboard", [".spinner"], [normal], {
    injectHtml: '<span class="spinner"></span>',
    injectSelector: ".spinner",
    cssHint: "common.min.css",
    forceInject: true,
  }),
  it("dashicon", "dashboard", [".dashicons"], [normal], {
    injectHtml: '<span class="dashicons dashicons-admin-post"></span>',
    injectSelector: ".dashicons",
    cssHint: "dashicons.min.css",
  }),
  it("tooltip", "dashboard", [".tooltip"], [normal], {
    optional: true,
    cssHint: "wp-pointer.min.css",
  }),
  it("healthGood", "siteHealth", [".health-check-body .good"], [normal], {
    pseudo: "::before",
    injectHtml: '<ul class="health-check-body"><li class="good">Probe</li></ul>',
    injectSelector: ".health-check-body .good",
    cssHint: "site-health.min.css",
  }),
  it("healthWarning", "siteHealth", [".health-check-body .warning"], [normal], {
    pseudo: "::before",
    injectHtml: '<ul class="health-check-body"><li class="warning">Probe</li></ul>',
    injectSelector: ".health-check-body .warning",
    cssHint: "site-health.min.css",
  }),
  it("healthError", "siteHealth", [".health-check-body .error"], [normal], {
    pseudo: "::before",
    injectHtml: '<ul class="health-check-body"><li class="error">Probe</li></ul>',
    injectSelector: ".health-check-body .error",
    cssHint: "site-health.min.css",
  }),
  it(
    "editorHeader",
    "postNew",
    [".interface-interface-skeleton__header", ".edit-post-header"],
    [normal],
    {
      optional: true,
    },
  ),
]

const entries = {}
const errors = []
const missing = []
const injectedKeys = []
const screenLog = []
function noteError(item, screen, err) {
  errors.push({ item: item.key, screen, message: String(err?.message ?? err) })
}

async function firstVisible(page, selectors) {
  for (const selector of selectors ?? []) {
    try {
      const all = page.locator(selector)
      const count = Math.min(await all.count(), 10)
      for (let index = 0; index < count; index++) {
        const locator = all.nth(index)
        if (await locator.isVisible().catch(() => false)) return locator
      }
    } catch {
      // Invalid selector for this document; try the next one.
    }
  }
  return null
}

async function firstLocator(page, selectors) {
  const visible = await firstVisible(page, selectors)
  if (visible) return visible
  for (const selector of selectors ?? []) {
    try {
      const locator = page.locator(selector).first()
      if ((await locator.count()) > 0) return locator
    } catch {
      // Invalid selector for this document; try the next one.
    }
  }
  return null
}

async function injectProbe(page, html) {
  await page.evaluate((markup) => {
    document.getElementById("__probe_holder")?.remove()
    const holder = document.createElement("div")
    holder.id = "__probe_holder"
    holder.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;opacity:0;"
    holder.innerHTML = markup
    ;(document.querySelector("#wpbody-content") ?? document.body).appendChild(holder)
  }, html)
  return page.locator("#__probe_holder")
}

async function removeHolder(page) {
  await page.evaluate(() => document.getElementById("__probe_holder")?.remove())
}

async function resetInteraction(page) {
  await page.mouse.move(1400, 850)
  await page.evaluate(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement) active.blur()
  })
  await page.waitForTimeout(20)
}

async function focusVisible(page, locator) {
  await locator.focus()
  await page.keyboard.press("Tab")
  await page.keyboard.press("Shift+Tab")
}

async function measure(locator, pseudo) {
  const raw = await locator.evaluate(
    (el, args) => {
      const cs = getComputedStyle(el, args.pseudo || undefined)
      const values = {}
      for (const prop of args.props) values[prop] = cs.getPropertyValue(prop).trim()
      return values
    },
    { props: PROPS, pseudo: pseudo ?? "" },
  )
  return summarize(raw)
}

function summarize(raw) {
  const out = { ...raw }
  const sides = ["top", "right", "bottom", "left"]
  const width = sides.map((s) => raw[`border-${s}-width`])
  const style = sides.map((s) => raw[`border-${s}-style`])
  const color = sides.map((s) => raw[`border-${s}-color`])
  if (width.every(Boolean)) {
    const uniform = sides.every(
      (_, i) => width[i] === width[0] && style[i] === style[0] && color[i] === color[0],
    )
    out.border = uniform
      ? `${width[0]} ${style[0]} ${color[0]}`
      : sides.map((s, i) => `${s}: ${width[i]} ${style[i]} ${color[i]}`).join("; ")
  } else {
    out.border = ""
  }
  out["border-radius"] = [
    raw["border-top-left-radius"],
    raw["border-top-right-radius"],
    raw["border-bottom-right-radius"],
    raw["border-bottom-left-radius"],
  ]
    .filter(Boolean)
    .join(" ")
  out.padding = sides
    .map((s) => raw[`padding-${s}`])
    .filter(Boolean)
    .join(" ")
  out.margin = sides
    .map((s) => raw[`margin-${s}`])
    .filter(Boolean)
    .join(" ")
  const outline = [raw["outline-width"], raw["outline-style"], raw["outline-color"]]
    .filter(Boolean)
    .join(" ")
  out.outline =
    raw["outline-offset"] && raw["outline-offset"] !== "0px"
      ? `${outline} ${raw["outline-offset"]}`
      : outline
  for (const s of sides) {
    for (const key of ["width", "style", "color"]) delete out[`border-${s}-${key}`]
    delete out[`padding-${s}`]
    delete out[`margin-${s}`]
  }
  for (const key of ["border-top-left-radius", "border-top-right-radius"]) delete out[key]
  for (const key of ["border-bottom-right-radius", "border-bottom-left-radius"]) delete out[key]
  return out
}

function sourceFor(item, state) {
  if (state.cssHint) return `css:${state.cssHint}`
  if (item.cssHint) return `css:${item.cssHint}`
  return cssSource(state.selectors?.[0] ?? item.selectors?.[0])
}

async function resolveInjected(page, item, state) {
  if (!state.injectHtml && !item.injectHtml) return null
  const holder = await injectProbe(page, state.injectHtml ?? item.injectHtml)
  const selector = state.injectSelector ?? item.injectSelector
  const locator = selector ? holder.locator(selector).first() : holder
  if ((await locator.count()) > 0) return { locator, source: sourceFor(item, state), holder }
  await removeHolder(page)
  return null
}

async function resolveState(page, item, state) {
  const selectors = state.selectors ?? item.selectors
  const live = await firstLocator(page, selectors)
  if (live) return { locator: live, source: null, holder: null }
  return resolveInjected(page, item, state)
}

async function probeItem(page, item) {
  const live = item.forceInject ? null : await firstVisible(page, item.selectors)
  let base = live ? { locator: live, source: null, holder: null } : null
  if (!base && item.injectHtml) {
    base = await resolveInjected(page, item, { name: "normal" })
  }
  if (!base) base = await resolveState(page, item, { name: "normal" })
  if (!base) return null
  const entry = {}
  const detail = {}
  try {
    for (const state of item.states) {
      let resolved = base
      if (state.action === "disabled" && (state.injectHtml || item.injectHtml)) {
        resolved = (await resolveInjected(page, item, state)) ?? base
      } else if (state.selectors || state.injectHtml) {
        resolved = (await resolveState(page, item, state)) ?? base
      }
      try {
        if (state.action === "hover") {
          await resolved.locator.hover()
        } else if (state.action === "hover-parent") {
          const parent = await firstLocator(page, [state.hoverFirst])
          if (parent) await parent.hover()
        } else if (state.action === "focus") {
          await resolved.locator.focus()
        } else if (state.action === "focus-visible") {
          await focusVisible(page, resolved.locator)
        }
        await page.waitForTimeout(40)
        entry[state.name] = await measure(resolved.locator, state.pseudo ?? item.pseudo)
      } catch (err) {
        noteError({ key: `${item.key}.${state.name}` }, item.screen, err)
      } finally {
        if (resolved.holder && resolved !== base) await removeHolder(page)
        await resetInteraction(page)
      }
      if (resolved.source) detail[state.name] = resolved.source
    }
  } finally {
    if (base.holder) await removeHolder(page)
  }
  if (Object.keys(entry).length === 0) return null
  if (base.source) injectedKeys.push(item.key)
  const out = { kaynak: base.source ?? item.screen, states: entry }
  if (Object.keys(detail).length > 0) out.kaynakDetay = detail
  return out
}

async function goto(page, path) {
  const url = new URL(path, base.endsWith("/") ? base : `${base}/`).href
  const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 })
  await page.waitForSelector("#wpwrap", { timeout: 20000 })
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {})
  return response
}

async function login(page) {
  const user = readEnv("REF_USER")
  const pass = readEnv("REF_PASS")
  if (!user || !pass) throw new Error("missing environment variables: REF_USER, REF_PASS")
  await page.goto(new URL("/wp-login.php", base).href, { waitUntil: "domcontentloaded" })
  await page.fill("#user_login", user)
  await page.fill("#user_pass", pass)
  await Promise.all([
    page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {}),
    page.click("#wp-submit"),
  ])
  if (page.url().includes("wp-login.php")) throw new Error("reference app sign-in failed")
}

function toHex(value) {
  const match = value?.match(/rgba?\(([^)]+)\)/)
  if (!match) return value ?? ""
  const parts = match[1].split(",").map((part) => part.trim())
  const [r, g, b] = parts.slice(0, 3).map(Number)
  const alpha = parts[3]
  const hex = `#${[r, g, b]
    .map((n) => Number(n).toString(16).padStart(2, "0"))
    .join("")}`.toLowerCase()
  return alpha !== undefined && Number(alpha) < 1 ? `${hex} (alpha ${alpha})` : hex
}

function firstColor(value) {
  const match = value?.match(/rgba?\([^)]*\)|#[0-9a-f]{3,8}/i)
  return match ? match[0] : ""
}

function leftBorderColor(value) {
  const match = value?.match(/left:\s*[^;]*?(rgba?\([^)]*\)|#[0-9a-f]{3,8})/i)
  return match ? match[1] : firstColor(value)
}

function firstToken(value) {
  return value?.trim().split(/\s+/)[0] ?? ""
}

function parseRgb(value) {
  const match = value?.match(/rgba?\(([^)]+)\)/)
  if (!match) return null
  return match[1]
    .split(",")
    .slice(0, 3)
    .map((part) => Number(part.trim()))
}

function luminance(rgb) {
  const channel = (value) => {
    const c = value / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2])
}

function contrast(fgValue, bgValue) {
  const fg = parseRgb(fgValue)
  const bg = parseRgb(bgValue)
  if (!fg || !bg) return null
  const l1 = luminance(fg)
  const l2 = luminance(bg)
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1]
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2))
}

function get(path) {
  const [key, state, ...rest] = path.split(".")
  const value = entries[key]?.states?.[state]?.[rest.join(".")]
  return typeof value === "string" ? value : undefined
}

function fmt(value) {
  if (!value) return "—"
  return String(value).replaceAll("|", "\\|")
}
const ROWS_31 = [
  ["body: background", ["body.normal.background-color"]],
  ["body: color", ["body.normal.color"]],
  ["table: background", ["listTable.normal.background-color"]],
  ["table: color", ["listTable.normal.color"]],
  ["dropdown / popover background", ["adminBarSubmenu.hover.background-color"]],
  [
    "menuCurrent / btnPrimary / pageTitleAction / rowLink: renk",
    [
      "menuCurrent.current.color",
      "buttonPrimary.normal.background-color",
      "pageTitleAction.normal.color",
      "rowTitleLink.normal.color",
    ],
  ],
  ["btnPrimary / menuCurrent: color", ["buttonPrimary.normal.color", "menuCurrent.current.color"]],
  ["rowAlt", ["tableRowAlt.normal.background-color"]],
  [
    "rowActions / subsubsub / description / screenMeta: color",
    [
      "rowActions.normal.color",
      "subsubsub.normal.color",
      "description.normal.color",
      "screenMetaToggle.normal.color",
    ],
  ],
  ["secondary button background", ["button.normal.background-color"]],
  [
    "hover zemini",
    [
      "button.hover.background-color",
      "adminBarItem.hover.background-color",
      "menuItem.hover.background-color",
    ],
  ],
  ["hata rengi", ["healthError.normal.color", "noticeError.normal.border"]],
  ["table: border", ["listTable.normal.border"]],
  ["input, select: border", ["inputText.normal.border"]],
  [
    "focus ring",
    [
      "button.focus-visible.outline",
      "button.focus-visible.box-shadow",
      "inputText.focus.outline",
      "inputText.focus.box-shadow",
      "ring.normal.color",
    ],
  ],
  ["adminbar, menu: background", ["adminmenu.normal.background-color"]],
  ["adminbarItem, menuItem: color", ["menuItem.normal.color", "adminBarItem.normal.color"]],
  ["menuCurrent: background", ["menuCurrent.current.background-color"]],
  ["menuCurrent: color", ["menuCurrent.current.color"]],
  ["submenu: background", ["submenu.normal.background-color"]],
  ["submenuItem: color", ["submenuItem.normal.color"]],
  ["menu separator", ["menuSeparator.normal.background-color", "menuSeparator.normal.border"]],
  [
    "menu focus",
    [
      "menuItem.focus.outline-color",
      "menuItem.focus-visible.outline-color",
      "menuItem.focus.box-shadow",
      "sidebarRing.normal.color",
    ],
  ],
  ["h1, form-table th: color", ["h1.normal.color", "formTableTh.normal.color"]],
  ["liste th: color, link: color", ["tableHeadTh.normal.color", "rowTitleLink.normal.color"]],
  ["td, footer: color", ["tableTd.normal.color", "wpFooter.normal.color"]],
  [
    "input, select, checkbox: color; checkbox: border",
    ["inputText.normal.color", "checkboxChecked.checked.border", "checkbox.normal.border"],
  ],
  ["notice (hata): background", ["noticeError.normal.background-color"]],
  [
    "success / warning / info notice",
    [
      "noticeSuccess.normal.background-color",
      "noticeWarning.normal.background-color",
      "noticeInfo.normal.background-color",
    ],
  ],
]

const ROWS_32 = [
  ["All elements: font-family", ["body.normal.font-family"]],
  ["Kod girdileri (monospace)", ["code.normal.font-family"]],
  ["body, td, button, adminbar: 13px / 1.4", ["body.normal.font-size", "body.normal.line-height"]],
  [
    "menuItem, input, select, liste th, form-table: 14px",
    [
      "inputText.normal.font-size",
      "menuItem.normal.font-size",
      "tableHeadTh.normal.font-size",
      "formTableTh.normal.font-size",
    ],
  ],
  [
    "h1: 23px / 1.3 / 400",
    ["h1.normal.font-size", "h1.normal.line-height", "h1.normal.font-weight"],
  ],
  ["Button label: 500", ["button.normal.font-weight"]],
  ["rowLink: 14px / 600", ["rowTitleLink.normal.font-size", "rowTitleLink.normal.font-weight"]],
  ["form-table th weight", ["formTableTh.normal.font-weight"]],
  [
    "Button/input/select/checkbox: radius 2px",
    ["button.normal.border-radius", "inputText.normal.border-radius"],
  ],
  ["Screen Options sekmesi: 0 0 4px 4px", ["screenMetaToggle.normal.border-radius"]],
  ["Table shadow", ["listTable.normal.box-shadow"]],
  ["Submenu (flyout) shadow", ["submenuFlyout.flyout.box-shadow"]],
]

const TOKENS = [
  ["--background", "body.normal.background-color", "bg-background"],
  ["--foreground", "body.normal.color", "text-foreground"],
  ["--card", "listTable.normal.background-color", "bg-card"],
  ["--card-foreground", "listTable.normal.color", "text-card-foreground"],
  [
    "--popover",
    "adminBarSubmenu.hover.background-color",
    "adminbar submenu; the content popover could not be measured without opening it",
  ],
  [
    "--popover-foreground",
    "adminBarSubmenuItem.hover.color",
    "content popover text; measured on the adminbar submenu",
  ],
  ["--primary", "menuCurrent.current.background-color", "bg-primary"],
  ["--primary-foreground", "menuCurrent.current.color", "text-primary-foreground"],
  [
    "--secondary",
    "button.normal.background-color",
    "measured transparent; suggested muted #f6f7f7",
  ],
  ["--secondary-foreground", "button.normal.color", "text-secondary-foreground"],
  ["--muted", "tableRowAlt.normal.background-color", "bg-muted"],
  ["--muted-foreground", "description.normal.color", "text-muted-foreground"],
  ["--accent", "button.hover.background-color", "button hover tone; adminbar hover #0c0c0c"],
  ["--accent-foreground", "button.hover.color", "text-accent-foreground"],
  ["--destructive", "healthError.normal.color", "text-destructive"],
  ["--destructive-foreground", "buttonPrimary.normal.color", "assumed on-primary white"],
  ["--border", "listTable.normal.border", "border-border"],
  ["--input", "inputText.normal.border", "border-input"],
  ["--ring", "ring.normal.color", "focus box-shadow rengi"],
  ["--radius", "button.normal.border-radius", "rounded-sm/md/lg"],
  ["--sidebar", "adminmenu.normal.background-color", "bg-sidebar"],
  ["--sidebar-foreground", "menuItem.normal.color", "text-sidebar-foreground"],
  ["--sidebar-primary", "menuCurrent.current.background-color", "bg-sidebar-primary"],
  ["--sidebar-primary-foreground", "menuCurrent.current.color", "text-sidebar-primary-foreground"],
  ["--sidebar-accent", "submenu.normal.background-color", "bg-sidebar-accent"],
  ["--sidebar-accent-foreground", "submenuItem.normal.color", "text-sidebar-accent-foreground"],
  [
    "--sidebar-border",
    "menuSeparator.normal.background-color",
    "separator transparent (5px gap); suggested sidebar #1e1e1e",
  ],
  ["--sidebar-ring", "sidebarRing.normal.color", "menu focus box-shadow color"],
  ["--wa-heading", "h1.normal.color", "text-wa-heading"],
  ["--wa-table-head", "tableHeadTh.normal.color", "text-wa-table-head"],
  ["--wa-table-cell", "tableTd.normal.color", "text-wa-table-cell"],
  ["--wa-control", "inputText.normal.color", "text-wa-control"],
  ["--wa-notice-error", "noticeError.normal.background-color", "bg-wa-notice-error"],
  ["--wa-notice-success", "noticeSuccess.normal.background-color", "bg-wa-notice-success"],
  ["--wa-notice-warning", "noticeWarning.normal.background-color", "bg-wa-notice-warning"],
  ["--wa-notice-info", "noticeInfo.normal.background-color", "bg-wa-notice-info"],
  ["--font-sans", "body.normal.font-family", "font-sans"],
  ["--font-mono", "code.normal.font-family", "font-mono"],
  ["--text-admin", "body.normal.font-size", "text-admin (1.4)"],
  ["--text-admin-lg", "inputText.normal.font-size", "text-admin-lg (1.4)"],
  ["--text-admin-title", "h1.normal.font-size", "text-admin-title (1.3)"],
  ["--shadow-wa-table", "listTable.normal.box-shadow", "shadow-wa-table"],
  ["--shadow-wa-flyout", "submenuFlyout.flyout.box-shadow", "shadow-wa-flyout"],
  ["--chart-1", "healthGood.normal.color", "Site Health good"],
  ["--chart-2", "healthWarning.normal.color", "Site Health warning"],
  ["--chart-3", "healthError.normal.color", "Site Health error"],
]

function resolveRow(paths) {
  const values = paths.map((path) => get(path)).filter(Boolean)
  const source = [...new Set(paths.map((path) => path.split(".")[0]))].join(", ")
  return { value: [...new Set(values)].join(" · "), source }
}

function buildMarkdown(meta) {
  const lines = []
  lines.push("# Reference app admin computed style measurement", "")
  lines.push(`- Generated: ${meta.generatedAt}`)
  lines.push(`- Kaynak: ${meta.baseUrl} (viewport ${meta.viewport.width}×${meta.viewport.height})`)
  lines.push(
    `- Measured elements: **${meta.measuredCount}**; not measurable: **${meta.missing.length}**`,
  )
  lines.push(`- Admin color scheme (body class): \`${meta.bodyClass}\``)
  lines.push("- Makine okunur: `.orkestra/reference-measure.json`", "")
  lines.push("## 1. docs/17 §3.1 — color mapping", "")
  lines.push("| Reference measurement | Value | Source |", "| --- | --- | --- |")
  for (const [label, paths] of ROWS_31) {
    const row = resolveRow(paths)
    lines.push(`| ${label} | ${fmt(row.value)} | ${fmt(row.source)} |`)
  }
  lines.push("", "## 2. docs/17 §3.2 — type, radius, shadow", "")
  lines.push("| Reference measurement | Value | Source |", "| --- | --- | --- |")
  for (const [label, paths] of ROWS_32) {
    const row = resolveRow(paths)
    lines.push(`| ${label} | ${fmt(row.value)} | ${fmt(row.source)} |`)
  }
  lines.push("", "## 3. Token proposal (shadcn / Bejamas)", "")
  lines.push("| Token | Reference value | Measurement | Note |", "| --- | --- | --- | --- |")
  for (const [token, path, note] of TOKENS) {
    const value = get(path) ?? ""
    const color = firstColor(value)
    let pretty = color ? toHex(color) : value
    if (token === "--popover") pretty = toHex(get("listTable.normal.background-color") ?? "")
    if (token === "--popover-foreground") pretty = toHex(get("body.normal.color") ?? "")
    if (token === "--secondary") pretty = toHex(get("tableRowAlt.normal.background-color") ?? "")
    if (token === "--sidebar-border") pretty = toHex(get("adminmenu.normal.background-color") ?? "")
    if (token === "--radius") pretty = firstToken(value)
    if (token.startsWith("--shadow")) pretty = value
    lines.push(`| \`${token}\` | ${fmt(pretty)} | ${fmt(value)} | ${fmt(note)} |`)
  }
  lines.push("", "### Ek notlar", "")
  lines.push(
    `- Site Health error color: ${fmt(get("healthError.normal.color"))}; notice left border: ${fmt(leftBorderColor(get("noticeError.normal.border")))}.`,
  )
  lines.push(
    `- Focus ring (button): ${fmt(get("button.focus-visible.outline"))}; box-shadow: ${fmt(get("button.focus-visible.box-shadow"))}.`,
  )
  lines.push(
    `- \`--radius\`: ${fmt(firstToken(get("button.normal.border-radius")))}; Screen Options: ${fmt(get("screenMetaToggle.normal.border-radius"))}.`,
  )
  lines.push(
    `- Table shadow: ${fmt(get("listTable.normal.box-shadow"))}; flyout shadow: ${fmt(get("submenuFlyout.flyout.box-shadow"))}.`,
  )
  lines.push(
    `- Chart colors could not be measured: the dashboard has no chart. Site Health status: good ${fmt(get("healthGood.normal.color"))}, warning ${fmt(get("healthWarning.normal.color"))}, error ${fmt(get("healthError.normal.color"))}.`,
  )
  lines.push(
    `- Comment count bubble (menu): display ${fmt(get("menuCount.normal.display"))} (no pending comments); ${fmt(get("menuCount.normal.height"))} height, ${fmt(get("menuCount.normal.border-radius"))} radius, ${fmt(get("menuCount.normal.background-color"))}.`,
  )
  lines.push("", "## 4. Kontrast (WCAG)", "")
  lines.push("| Pair | Ratio |", "| --- | --- |")
  for (const row of meta.contrast) {
    lines.push(`| ${row.pair} | ${row.ratio ?? "—"} |`)
  }
  lines.push("", "## 5. Not measurable", "")
  if (meta.missing.length === 0) {
    lines.push("Yok.")
  } else {
    lines.push("| Element | Searched screen(s) | Note |", "| --- | --- | --- |")
    for (const item of meta.missing) {
      lines.push(`| ${item.key} | ${item.screens.join(", ")} | ${fmt(item.note ?? "")} |`)
    }
  }
  lines.push("", "## 6. Ekranlar", "")
  lines.push("| Screen | Path | HTTP | Title |", "| --- | --- | --- | --- |")
  for (const screen of meta.screens) {
    lines.push(
      `| ${screen.id} | \`${screen.path}\` | ${screen.status ?? "—"} | ${fmt(screen.title)} |`,
    )
  }
  lines.push("")
  lines.push(
    `Injected elements (not on screen; measured with the same loaded CSS): ${
      meta.injected.length > 0 ? meta.injected.map((key) => `\`${key}\``).join(", ") : "yok"
    }.`,
  )
  if (meta.errors.length > 0) {
    lines.push("", "Measurement errors:", "")
    for (const error of meta.errors) {
      lines.push(`- \`${error.item}\` (${error.screen}): ${error.message}`)
    }
  }
  lines.push("", "## 7. All measurements (summary)", "")
  lines.push(
    "| Element | Status | color | background | border | radius | font | shadow / outline |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
  )
  for (const key of Object.keys(entries)) {
    const states = entries[key].states ?? {}
    for (const [state, values] of Object.entries(states)) {
      const font = [values["font-size"], values["font-weight"], values["line-height"]]
        .filter(Boolean)
        .join(" / ")
      const extra =
        values["box-shadow"] && values["box-shadow"] !== "none"
          ? values["box-shadow"]
          : values.outline
      lines.push(
        `| \`${key}\` | ${state} | ${fmt(values.color)} | ${fmt(values["background-color"])} | ${fmt(values.border)} | ${fmt(values["border-radius"])} | ${fmt(font)} | ${fmt(extra)} |`,
      )
    }
  }
  lines.push("")
  return `${lines.join("\n")}\n`
}
async function measureResponsive(page) {
  const result = {}
  for (const width of [960, 782]) {
    await page.setViewportSize({ width, height: 900 })
    await page.waitForTimeout(250)
    const menu = await page.locator("#adminmenu").evaluate((el) => {
      const cs = getComputedStyle(el)
      return { width: cs.width, display: cs.display, visibility: cs.visibility }
    })
    const bar = await page.locator("#wpadminbar").evaluate((el) => {
      const cs = getComputedStyle(el)
      return { height: cs.height, minHeight: cs.minHeight }
    })
    result[`layoutAt${width}`] = {
      kaynak: `dashboard@${width}px`,
      states: {
        normal: {
          "adminmenu-width": menu.width,
          "adminmenu-display": menu.display,
          "adminmenu-visibility": menu.visibility,
          "wpadminbar-height": bar.height,
          "wpadminbar-min-height": bar.minHeight,
        },
      },
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(250)
  await page.evaluate(() => document.body.classList.add("folded"))
  await page.waitForTimeout(250)
  const folded = await page.locator("#adminmenu").evaluate((el) => {
    const cs = getComputedStyle(el)
    return { width: cs.width, display: cs.display }
  })
  await page.evaluate(() => document.body.classList.remove("folded"))
  result.menuFolded = {
    source: "dashboard (body.folded simulation)",
    states: { normal: { "adminmenu-width": folded.width, "adminmenu-display": folded.display } },
  }
  return result
}

const browser = await chromium.launch({ executablePath: chrome, headless: true })
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "reduce",
})
const page = await context.newPage()

try {
  await login(page)
  for (const [id, path] of Object.entries(SCREENS)) {
    let status = null
    let title = ""
    try {
      const response = await goto(page, path)
      status = response?.status() ?? null
      title = await page.title()
      if (page.url().includes("wp-login.php"))
        throw new Error("session dropped; redirected to sign-in")
    } catch (err) {
      screenLog.push({ id, path, status, title: "" })
      noteError({ key: `screen:${id}` }, id, err)
      continue
    }
    screenLog.push({ id, path, status, title })
    const items = ITEMS.filter((item) => item.screen === id)
    for (const item of items) {
      try {
        const result = await probeItem(page, item)
        if (result) {
          entries[item.key] = result
        } else {
          missing.push({
            key: item.key,
            screens: [id],
            note: item.optional ? "optional; not on screen" : "selector not found",
          })
        }
      } catch (err) {
        noteError(item, id, err)
        missing.push({ key: item.key, screens: [id], note: "measurement error" })
      }
    }
    await resetInteraction(page)
    console.log(`${id}: ${items.length} elements tried`)
  }
  missing.push({
    key: "chartRenkleri",
    screens: ["dashboard", "siteHealth"],
    note: "no chart on the dashboard; Site Health status colors are under the health* keys",
  })

  await goto(page, SCREENS.dashboard)
  const bodyClass = (await page.locator("body").getAttribute("class")) ?? ""
  Object.assign(entries, await measureResponsive(page))
  const solid = (...values) => {
    for (const value of values) {
      const color = firstColor(value)
      if (color && !/^rgba?\(0,\s*0,\s*0,\s*0\)$/.test(color)) return color
    }
    return ""
  }
  const ring = solid(
    get("button.focus-visible.box-shadow"),
    get("inputText.focus.box-shadow"),
    get("inputText.focus.border"),
  )
  entries.ring = { kaynak: "hesap (focus stilleri)", states: { normal: { color: ring } } }
  const sidebarRing =
    solid(get("menuItem.focus-visible.box-shadow"), get("menuItem.focus.box-shadow")) || ring
  entries.sidebarRing = {
    source: "account (menu focus styles)",
    states: { normal: { color: sidebarRing } },
  }
  missing.push({
    key: "icerikPopover",
    screens: ["postNew", "siteHealth"],
    note: "opening the content popover needs a click; the adminbar submenu was measured",
  })

  const meta = {
    generatedAt: new Date().toISOString(),
    baseUrl: base,
    viewport: { width: 1440, height: 900 },
    bodyClass,
    measuredCount: Object.keys(entries).length,
    screens: screenLog,
    missing,
    injected: [...new Set(injectedKeys)],
    errors,
    contrast: [
      {
        pair: "muted-foreground / background",
        ratio: contrast(get("description.normal.color"), get("body.normal.background-color")),
      },
      {
        pair: "sidebar-accent-foreground / sidebar-accent",
        ratio: contrast(get("submenuItem.normal.color"), get("submenu.normal.background-color")),
      },
      {
        pair: "primary-foreground / primary",
        ratio: contrast(
          get("menuCurrent.current.color"),
          get("menuCurrent.current.background-color"),
        ),
      },
      {
        pair: "table cell / card",
        ratio: contrast(get("tableTd.normal.color"), get("listTable.normal.background-color")),
      },
    ],
  }

  mkdirSync(outDir, { recursive: true })
  const flat = {}
  for (const [key, value] of Object.entries(entries)) {
    const { states, ...rest } = value
    flat[key] = { ...rest, ...states }
  }
  writeFileSync(
    join(outDir, "reference-measure.json"),
    `${JSON.stringify({ _meta: meta, ...flat }, null, 2)}\n`,
  )
  writeFileSync(join(outDir, "reference-measure.md"), buildMarkdown(meta))
  console.log(
    `ok: ${meta.measuredCount} elements; ${meta.missing.length} not measurable; ${meta.errors.length} errors`,
  )
} finally {
  await context.close()
  await browser.close()
}
