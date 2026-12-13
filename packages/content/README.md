# packages/content

Content layer for Astro (docs/05): the `waLoader` live collection loader, query
helpers (`getWaCollection`, `getWaEntry`, `getSiteSettings`), the permalink
builder and path resolver, preview token checks and the tagged page cache.

The host app calls `configureContent(() => platform)` once; every helper reads
the platform through it.
