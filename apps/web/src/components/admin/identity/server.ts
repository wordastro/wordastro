// Server-side loader and form handler for Appearance → Identity.
import { getOptions, listMedia, ServiceError, setOptions } from "@wa/core"
import type { AstroGlobal } from "astro"
import type { AdminContext } from "@/lib/admin"

const OPTION_KEYS = ["site:blogname", "site:blogdescription", "site:logo", "site:site_icon"]

export interface IdentityScreen {
  values: Record<string, string>
  notice: { kind: "success" | "error"; message: string } | null
  images: Awaited<ReturnType<typeof listMedia>>["items"]
}

export async function loadIdentityScreen(
  Astro: AstroGlobal,
  admin: AdminContext,
): Promise<IdentityScreen> {
  const { ctx } = admin
  const { t } = admin.i18n
  const stored = await getOptions(ctx, OPTION_KEYS)
  let values: Record<string, string> = {
    blogname: typeof stored["site:blogname"] === "string" ? stored["site:blogname"] : "",
    blogdescription:
      typeof stored["site:blogdescription"] === "string" ? stored["site:blogdescription"] : "",
    logo: typeof stored["site:logo"] === "string" ? stored["site:logo"] : "",
    site_icon: typeof stored["site:site_icon"] === "string" ? stored["site:site_icon"] : "",
  }
  let notice: IdentityScreen["notice"] = null
  if (Astro.url.searchParams.get("uploaded") === "1") {
    notice = { kind: "success", message: t("Media uploaded.") }
  }
  if (Astro.request.method === "POST") {
    const form = await Astro.request.formData()
    values = {
      blogname: String(form.get("blogname") ?? "").trim(),
      blogdescription: String(form.get("blogdescription") ?? "").trim(),
      logo: String(form.get("logo") ?? "").trim(),
      site_icon: String(form.get("site_icon") ?? "").trim(),
    }
    try {
      await setOptions(ctx, {
        "site:blogname": values.blogname,
        "site:blogdescription": values.blogdescription,
        "site:logo": values.logo,
        "site:site_icon": values.site_icon,
      })
      notice = { kind: "success", message: t("Identity saved.") }
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      notice = { kind: "error", message: Object.values(error.fields ?? {})[0] ?? error.message }
      Astro.response.status = error.status
    }
  }
  const library = await listMedia(ctx, { type: "images", perPage: 40 }).catch(() => ({ items: [] }))
  return { values, notice, images: library.items }
}
