// Public robots policy and sitemap pointer (docs/11 seo).

import { getSiteSettings } from "@wa/content"
import type { APIRoute } from "astro"

export const prerender = false

export const GET: APIRoute = async ({ url }) => {
  const settings = await getSiteSettings()
  const publicSite = !(
    settings.blog_public === false ||
    settings.blog_public === 0 ||
    settings.blog_public === "0" ||
    settings.blog_public === "false"
  )
  const body = publicSite
    ? `User-agent: *\nAllow: /\nDisallow: /wa-admin/\nDisallow: /wa-api/\n\nSitemap: ${new URL("/sitemap.xml", url.origin).href}\n`
    : "User-agent: *\nDisallow: /\n"
  return new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=600",
    },
  })
}
