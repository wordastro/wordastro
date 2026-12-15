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
  const sitemap = `Sitemap: ${new URL("/sitemap.xml", url.origin).href}`
  const custom = typeof settings.robots_txt === "string" ? settings.robots_txt.trim() : ""
  const body = !publicSite
    ? "User-agent: *\nDisallow: /\n"
    : custom
      ? `${/^sitemap:/im.test(custom) ? custom : `${custom}\n\n${sitemap}`}\n`
      : `User-agent: *\nAllow: /\nDisallow: /wa-admin/\nDisallow: /wa-api/\n\n${sitemap}\n`
  return new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=600",
    },
  })
}
