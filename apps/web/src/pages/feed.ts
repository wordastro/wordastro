// Short alias used by feed readers that expect /feed/ or /feed (no extension).
import type { APIRoute } from "astro"

export const prerender = false

export const GET: APIRoute = ({ redirect }) => redirect("/feed.xml", 301)
