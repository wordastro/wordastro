import type { APIRoute } from "astro"
import { callAuthApi, redirectWithCookies } from "@/lib/admin"

export const prerender = false

/** The user menu's sign-out form: ends the session and returns to the login screen. */
export const POST: APIRoute = async ({ request }) => {
  const response = await callAuthApi(request, "/sign-out", {})
  return redirectWithCookies(response, "/wa-admin/login")
}
