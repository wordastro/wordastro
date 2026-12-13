# packages/admin

Reusable admin pieces: Astro components rendered on the server, Bejamas UI from `@wa/ui`,
small `<script>` islands only where interaction needs them.

- `AdminLayout.astro`: admin bar, left menu from the manifest, collapse toggle, content `.wrap`, footer.
- `WaListTable.astro`: config-driven list table (status tabs, search, sort, bulk and row actions, pagination).
- `WaSettingsForm.astro`: config-driven form-table for Settings screens.
- `api.ts`: typed `hono/client` RPC client (`X-WA-Request: 1`, same-origin credentials).
- `stores.ts`: nanostores `$prefs`, persisted to localStorage.
- `list-query.ts`: list state in the query string.
