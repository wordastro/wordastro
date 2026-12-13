// Configuration types for `WaListTable` (docs/06 §1); screens map their data into these.

export interface ListTab {
  /** Query value for `post_status`; empty for "All". */
  key: string
  label: string
  count: number
}

export interface ListColumn {
  key: string
  label: string
  sortable?: boolean
}

/** A row action is a link, or a submit button that posts `row_action=<value>` with the list form. */
export interface RowAction {
  label: string
  href?: string
  submit?: string
  destructive?: boolean
}

export interface ListRow {
  id: string
  title: string
  /** Edit link of the primary column. */
  href?: string
  /** Shown after the title, e.g. "Draft". */
  state?: string
  /** Plain-text cells for the non-primary columns, by column key. */
  cells: Record<string, string>
  actions: RowAction[]
}

export interface BulkAction {
  value: string
  label: string
}
