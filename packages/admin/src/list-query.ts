// List table state lives in the query string (docs/06 §1 "URL sync"): status, s, orderby, order, paged.

export interface ListState {
  status: string
  s: string
  orderby: string
  order: "asc" | "desc"
  page: number
}

export const LIST_DEFAULTS: ListState = {
  status: "",
  s: "",
  orderby: "date",
  order: "desc",
  page: 1,
}

/** Reads the list state; unknown sort columns fall back to the default. */
export function readListState(params: URLSearchParams, sortable: readonly string[]): ListState {
  const orderby = params.get("orderby") ?? ""
  const page = Number.parseInt(params.get("paged") ?? "", 10)
  return {
    status: (params.get("post_status") ?? "").slice(0, 20),
    s: (params.get("s") ?? "").trim().slice(0, 200),
    orderby: sortable.includes(orderby) ? orderby : LIST_DEFAULTS.orderby,
    order: params.get("order") === "asc" ? "asc" : "desc",
    page: Number.isFinite(page) && page > 0 ? page : 1,
  }
}

/**
 * The URL for `state` with `change` applied; default values are left out.
 * Changing anything but the page resets to page 1.
 */
export function listHref(path: string, state: ListState, change: Partial<ListState>): string {
  const next = { ...state, ...change }
  if (change.page === undefined) next.page = 1
  const params = new URLSearchParams()
  if (next.status) params.set("post_status", next.status)
  if (next.s) params.set("s", next.s)
  if (next.orderby !== LIST_DEFAULTS.orderby || next.order !== LIST_DEFAULTS.order) {
    params.set("orderby", next.orderby)
    params.set("order", next.order)
  }
  if (next.page > 1) params.set("paged", String(next.page))
  const query = params.toString()
  return query ? `${path}?${query}` : path
}

/** Header link for a sortable column: first click sorts ascending, the next flips it. */
export function sortHref(path: string, state: ListState, column: string): string {
  const order = state.orderby === column && state.order === "asc" ? "desc" : "asc"
  return listHref(path, state, { orderby: column, order })
}

export function ariaSort(state: ListState, column: string): "ascending" | "descending" | "none" {
  if (state.orderby !== column) return "none"
  return state.order === "asc" ? "ascending" : "descending"
}
