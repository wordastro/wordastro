# Dashicon to Lucide mapping

The reference admin uses Dashicons. `@wa/icons` re-exports the closest Lucide icon for each
one in both entries: `@wa/icons/astro` and `@wa/icons/svelte`. Default size stays 20px, the
Dashicons render size (Lucide defaults to 24px, so callers pass `size={20}`).

Brand icons (Facebook, Instagram, LinkedIn, Pinterest, Reddit, Spotify, Twitch, Twitter, WhatsApp,
YouTube) are not part of Lucide; the nearest generic glyph is used and marked below.

| Dashicon                          | Lucide                     | Use                                  |
| --------------------------------- | -------------------------- | ------------------------------------ |
| `dashicons-admin-appearance`      | `Palette`                  | Appearance menu                      |
| `dashicons-admin-comments`        | `MessageSquare`            | Comments menu                        |
| `dashicons-admin-customizer`      | `SlidersHorizontal`        | Customizer menu                      |
| `dashicons-admin-generic`         | `Cog`                      | Generic admin menu                   |
| `dashicons-admin-links`           | `Link`                     | Links menu                           |
| `dashicons-admin-media`           | `Image`                    | Media menu                           |
| `dashicons-admin-network`         | `Network`                  | Network menu                         |
| `dashicons-admin-page`            | `FileText`                 | Pages menu                           |
| `dashicons-admin-plugins`         | `Plug`                     | Plugins menu                         |
| `dashicons-admin-post`            | `Pin`                      | Posts menu                           |
| `dashicons-admin-settings`        | `Settings`                 | Settings menu                        |
| `dashicons-admin-tools`           | `Wrench`                   | Tools menu                           |
| `dashicons-admin-users`           | `Users`                    | Users menu                           |
| `dashicons-archive`               | `Archive`                  | Archive action                       |
| `dashicons-arrow-down`            | `ArrowDown`                | Sort and collapse affordance         |
| `dashicons-awards`                | `Award`                    | Awards                               |
| `dashicons-book-alt`              | `BookOpen`                 | Documentation                        |
| `dashicons-calendar`              | `Calendar`                 | Date                                 |
| `dashicons-calendar-alt`          | `CalendarDays`             | Date picker                          |
| `dashicons-cart`                  | `ShoppingCart`             | Commerce                             |
| `dashicons-chart-area`            | `ChartArea`                | Area chart                           |
| `dashicons-chart-bar`             | `ChartBar`                 | Bar chart                            |
| `dashicons-chart-line`            | `ChartLine`                | Line chart                           |
| `dashicons-clock`                 | `Clock`                    | Time                                 |
| `dashicons-cloud-upload`          | `CloudUpload`              | Upload                               |
| `dashicons-columns`               | `Columns3`                 | Screen columns                       |
| `dashicons-css`                   | `FileCode`                 | CSS file                             |
| `dashicons-dashboard`             | `LayoutDashboard`          | Dashboard menu                       |
| `dashicons-database-export`       | `DatabaseBackup`           | Database export                      |
| `dashicons-dismiss`               | `X`                        | Close                                |
| `dashicons-edit`                  | `Pencil`                   | Edit                                 |
| `dashicons-editor-code`           | `Code`                     | Code block                           |
| `dashicons-editor-help`           | `CircleQuestionMark`       | Help                                 |
| `dashicons-editor-ol`             | `ListOrdered`              | Ordered list                         |
| `dashicons-editor-paragraph`      | `Pilcrow`                  | Paragraph                            |
| `dashicons-editor-table`          | `Table`                    | Table block                          |
| `dashicons-editor-textcolor`      | `Baseline`                 | Text colour                          |
| `dashicons-edit-page`             | `FilePen`                  | Edit page                            |
| `dashicons-email`                 | `Mail`                     | Email                                |
| `dashicons-email-alt`             | `AtSign`                   | Email alternate                      |
| `dashicons-external`              | `ExternalLink`             | Open externally                      |
| `dashicons-facebook-alt`          | `ThumbsUp`                 | Facebook (brand icon not in Lucide)  |
| `dashicons-format-chat`           | `MessageCircle`            | Chat                                 |
| `dashicons-format-gallery`        | `Images`                   | Gallery                              |
| `dashicons-format-image`          | `Image`                    | Image                                |
| `dashicons-forms`                 | `ClipboardList`            | Forms                                |
| `dashicons-groups`                | `UsersRound`               | Groups                               |
| `dashicons-hammer`                | `Hammer`                   | Build                                |
| `dashicons-heart`                 | `Heart`                    | Like                                 |
| `dashicons-hidden`                | `EyeOff`                   | Hidden                               |
| `dashicons-instagram`             | `Camera`                   | Instagram (brand icon not in Lucide) |
| `dashicons-layout`                | `LayoutTemplate`           | Layout                               |
| `dashicons-linkedin`              | `BriefcaseBusiness`        | LinkedIn (brand icon not in Lucide)  |
| `dashicons-list`                  | `List`                     | List                                 |
| `dashicons-list-view`             | `Rows3`                    | List view                            |
| `dashicons-location`              | `MapPin`                   | Location                             |
| `dashicons-lock`                  | `Lock`                     | Locked                               |
| `dashicons-media-default`         | `File`                     | Generic file                         |
| `dashicons-media-document`        | `FileText`                 | Document                             |
| `dashicons-megaphone`             | `Megaphone`                | Announcement                         |
| `dashicons-menu`                  | `Menu`                     | Menu                                 |
| `dashicons-minus`                 | `Minus`                    | Remove                               |
| `dashicons-networking`            | `Network`                  | Network                              |
| `dashicons-no`                    | `CircleX`                  | Negative                             |
| `dashicons-performance`           | `Gauge`                    | Performance                          |
| `dashicons-pinterest`             | `Pin`                      | Pinterest (brand icon not in Lucide) |
| `dashicons-plus`                  | `Plus`                     | Add                                  |
| `dashicons-portfolio`             | `Briefcase`                | Portfolio                            |
| `dashicons-randomize`             | `Shuffle`                  | Randomise                            |
| `dashicons-reddit`                | `MessagesSquare`           | Reddit (brand icon not in Lucide)    |
| `dashicons-rest-api`              | `Webhook`                  | REST API                             |
| `dashicons-screenoptions`         | `SlidersHorizontal`        | Screen options                       |
| `dashicons-share`                 | `Share2`                   | Share                                |
| `dashicons-shield`                | `Shield`                   | Security                             |
| `dashicons-spotify`               | `AudioLines`               | Spotify (brand icon not in Lucide)   |
| `dashicons-star-filled`           | `Star`                     | Starred                              |
| `dashicons-tag`                   | `Tag`                      | Tag                                  |
| `dashicons-tickets-alt`           | `Ticket`                   | Ticket                               |
| `dashicons-translation`           | `Languages`                | Translation                          |
| `dashicons-twitch`                | `Video`                    | Twitch (brand icon not in Lucide)    |
| `dashicons-twitter`               | `Bird`                     | Twitter (brand icon not in Lucide)   |
| `dashicons-update`                | `RotateCw`                 | Update                               |
| `dashicons-video-alt3`            | `Video`                    | Video                                |
| `dashicons-visibility`            | `Eye`                      | Visible                              |
| `dashicons-warning`               | `TriangleExclamationPoint` | Warning                              |
| `dashicons-welcome-widgets-menus` | `LayoutGrid`               | Widgets and menus                    |
| `dashicons-whatsapp`              | `Phone`                    | WhatsApp (brand icon not in Lucide)  |
| `dashicons-yes`                   | `Check`                    | Positive                             |
| `dashicons-yes-alt`               | `CircleCheck`              | Confirmed                            |
| `dashicons-youtube`               | `Play`                     | YouTube (brand icon not in Lucide)   |

## Block editor

The block editor (`@wa/editor`) uses these icons without a Dashicon counterpart: `Bold`,
`Check`, `ChevronDown`, `ChevronLeft`, `ChevronRight`, `ChevronUp`, `CodeXml`, `Contrast` (draft
status), `Copy`, `EllipsisVertical`, `Feather`, `GripVertical` (drag handle), `Group`, `Heading`,
`Italic`, `Laptop`, `PanelRight`, `Quote`, `Redo2`, `Search`, `SlidersHorizontal`,
`TextAlignStart`, `TextAlignCenter`, `TextAlignEnd`, `Undo2` (plus `Pilcrow`, `List`, `Image`,
`Link`, `Minus`, `Plus`, `X` from the table above).
