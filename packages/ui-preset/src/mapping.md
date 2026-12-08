# WordAstro UI tokens

`packages/ui-preset/src/tokens.json` is the source of truth; `theme.css` is generated from it
(`node packages/ui-preset/build-theme.mjs`). Every token is a CSS custom property and a Tailwind
utility: `bg-background`, `text-wa-heading`, `border-input`, `shadow-wa-table`, and so on.

`measured: false` means the value is a CMS-core or table placeholder until the first reference
visual-parity measurement (docs/17 §9) replaces it.

## Colours

| Token                        | Role                                | Value     | Source                             |
| ---------------------------- | ----------------------------------- | --------- | ---------------------------------- |
| `background`                 | body background                     | `#f0f0f0` | reference body: background         |
| `foreground`                 | body text                           | `#3c434a` | reference body: color              |
| `card`                       | table / card surface                | `#ffffff` | reference table: background        |
| `card-foreground`            | table / card text                   | `#3c434a` | reference table: color             |
| `popover`                    | popover surface                     | `#ffffff` | placeholder (measured: false)      |
| `popover-foreground`         | popover text                        | `#3c434a` | reference foreground               |
| `primary`                    | primary action, current menu        | `#3858e9` | reference menuCurrent / btnPrimary |
| `primary-foreground`         | text on primary                     | `#ffffff` | reference btnPrimary: color        |
| `secondary`                  | secondary surface (unused in admin) | `#f6f7f7` | placeholder (measured: false)      |
| `secondary-foreground`       | secondary text                      | `#3c434a` | reference body: color              |
| `muted`                      | striped row surface                 | `#f6f7f7` | reference rowAlt                   |
| `muted-foreground`           | row actions, descriptions           | `#646970` | reference rowActions / description |
| `accent`                     | hover surface                       | `#f6f7f7` | placeholder (measured: false)      |
| `accent-foreground`          | hover text                          | `#3c434a` | reference body: color              |
| `destructive`                | error colour                        | `#d63638` | CMS core (measured: false)         |
| `destructive-foreground`     | text on destructive                 | `#ffffff` | reference primary-foreground       |
| `border`                     | table / panel border                | `#c3c4c7` | reference table: border            |
| `input`                      | input / select border               | `#949494` | reference input: border            |
| `ring`                       | focus ring                          | `#3858e9` | `--primary` (measured: false)      |
| `wa-heading`                 | h1 / form-table heading             | `#1d2327` | reference h1, form-table th        |
| `wa-table-head`              | list heading, links                 | `#2c3338` | reference list th, link            |
| `wa-table-cell`              | table cells, footer                 | `#50575e` | reference td, footer               |
| `wa-control`                 | input text, checkbox border         | `#1e1e1e` | reference input/select/checkbox    |
| `wa-notice-error`            | error notice background             | `#fcf0f0` | reference error notice             |
| `wa-notice-success`          | success notice background           | `#edfaef` | CMS core (measured: false)         |
| `wa-notice-warning`          | warning notice background           | `#fcf9e8` | CMS core (measured: false)         |
| `wa-notice-info`             | info notice background              | `#f0f6fc` | CMS core (measured: false)         |
| `sidebar`                    | admin bar / side menu               | `#1e1e1e` | reference adminbar, menu           |
| `sidebar-foreground`         | admin bar / menu text               | `#ffffff` | reference adminbarItem, menuItem   |
| `sidebar-primary`            | current top menu                    | `#3858e9` | reference menuCurrent: background  |
| `sidebar-primary-foreground` | text on current menu                | `#ffffff` | reference menuCurrent: color       |
| `sidebar-accent`             | open submenu                        | `#0c0c0c` | reference submenu: background      |
| `sidebar-accent-foreground`  | submenu item text                   | `#bcbcbc` | reference submenuItem: color       |
| `sidebar-border`             | menu divider                        | `#1e1e1e` | placeholder (measured: false)      |
| `sidebar-ring`               | menu focus                          | `#3858e9` | `--primary` (measured: false)      |

`chart-1`…`chart-5` are deferred until Dashboard/Site Health charts are measured (docs/17 §3.1).

## Typography, radius, shadow, breakpoints

| Token                    | Role                        | Value                       | Source                            |
| ------------------------ | --------------------------- | --------------------------- | --------------------------------- |
| `font-sans`              | all text                    | system UI stack             | reference font-family             |
| `font-mono`              | code / URL inputs           | `monospace`                 | placeholder (measured: false)     |
| `text-admin`             | body, td, button, admin bar | `13px` / `1.4`              | reference body, td, button        |
| `text-admin-lg`          | menu, input, select, th     | `14px` / `1.4`              | reference menuItem, input, select |
| `text-admin-title`       | page h1                     | `23px` / `1.3`              | reference h1                      |
| `font-weight-wa-form-th` | form-table heading          | `600`                       | placeholder (measured: false)     |
| `radius`                 | controls and buttons        | `2px`                       | reference button/input/checkbox   |
| `shadow-wa-table`        | list table shadow           | `0 1px 1px rgba(0,0,0,.04)` | reference table shadow            |
| `shadow-wa-flyout`       | side menu flyout            | `0 3px 5px rgba(0,0,0,.2)`  | reference flyout shadow           |
| `breakpoint-admin-sm`    | mobile admin bar            | `783px`                     | CMS core (measured: false)        |
| `breakpoint-admin-md`    | collapsed side menu         | `961px`                     | CMS core (measured: false)        |

`--radius-sm`, `--radius-md` and `--radius-lg` all point at `--radius` because the shadcn offsets
would go negative at 2px. `--radius-xl` is `calc(var(--radius) * 2)`.
