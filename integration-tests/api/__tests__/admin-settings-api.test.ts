import { afterEach, expect, it } from "vitest"
import {
  call,
  describeEachTarget,
  json,
  openAuthApp,
  openRegistration,
  signUp,
  type TestDb,
} from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string; fields?: Record<string, string> }
}

const PAGE_KEYS = {
  general: {
    "site:blogname": "Settings Site",
    "site:blogdescription": "Notes",
    "site:admin_email": "admin@example.com",
    "site:timezone_string": "UTC",
    "site:date_format": "custom",
    "site:date_format_custom": "Y/m/d",
    "site:time_format": "H:i",
    "site:time_format_custom": "H:i",
    "site:start_of_week": 1,
    "site:locale": "tr",
  },
  writing: {
    "site:default_category": "01CATEGORY",
    "site:default_post_format": "quote",
    "site:default_editor_mode": "markdown",
    "site:editor_mode_switch": false,
    "site:ping_sites": "https://example.com/websub",
  },
  reading: {
    "site:show_on_front": "page",
    "site:page_on_front": "01PAGE",
    "site:page_for_posts": "01POSTS",
    "site:posts_per_page": 12,
    "site:posts_per_rss": 8,
    "site:rss_use_excerpt": "excerpt",
    "site:blog_public": false,
  },
  discussion: {
    "site:default_pingback_flag": false,
    "site:default_ping_status": true,
    "site:default_comment_status": true,
    "site:require_name_email": true,
    "site:comment_registration": false,
    "site:close_comments_for_old_posts": true,
    "site:close_comments_days_old": 30,
    "site:show_comments_cookies_opt_in": true,
    "site:thread_comments": true,
    "site:thread_comments_depth": 4,
    "site:page_comments": true,
    "site:comments_per_page": 25,
    "site:default_comments_page": "first",
    "site:comment_order": "newer",
    "site:comments_notify": false,
    "site:moderation_notify": true,
    "site:comment_moderation": true,
    "site:comment_previously_approved": false,
    "site:comment_max_links": 3,
    "site:moderation_keys": "casino\nloan",
    "site:disallowed_keys": "spam",
    "site:show_avatars": true,
    "site:avatar_rating": "PG",
    "site:avatar_default": "identicon",
  },
  media: {
    "site:thumbnail_size_w": 120,
    "site:thumbnail_size_h": 120,
    "site:thumbnail_crop": true,
    "site:medium_size_w": 320,
    "site:medium_size_h": 240,
    "site:large_size_w": 1280,
    "site:large_size_h": 720,
    "site:uploads_use_yearmonth_folders": true,
    "site:image_output_format": "webp_all",
    "site:strip_exif": true,
  },
  permalinks: {
    "site:permalink_structure": "/%year%/%monthnum%/%postname%/",
    "site:category_base": "topics",
    "site:tag_base": "labels",
    "site:trailing_slash": "never",
    "site:permalink_posts": "/notes/{slug}",
  },
  privacy: { "site:page_for_privacy_policy": "01POLICY" },
  security: {
    "site:csp_mode": "enforce",
    "site:csp_admin_scripts": false,
    "site:csp_extra_connect-src": "https://api.example.com",
    "site:csp_extra_font-src": "https://fonts.example.com",
    "site:csp_extra_style-src": "'self'",
    "site:csp_extra_img-src": "https://img.example.com",
    "site:csp_extra_frame-src": "https://player.example.com",
    "site:csp_extra_script-src": "https://cdn.example.com",
  },
  site: {
    "site:logo": "/media/logo.svg",
    "site:logo_dark": "/media/logo-dark.svg",
    "site:favicon": "/media/favicon.svg",
    "site:site_icon": "/media/icon.png",
    "site:social_x": "https://x.com/example",
    "site:social_facebook": "https://facebook.com/example",
    "site:social_instagram": "https://instagram.com/example",
    "site:social_linkedin": "https://linkedin.com/company/example",
    "site:social_youtube": "https://youtube.com/@example",
    "site:social_github": "https://github.com/example",
    "site:social_bluesky": "https://bsky.app/profile/example",
    "site:social_mastodon": "https://mastodon.social/@example",
    "site:social_tiktok": "https://tiktok.com/@example",
    "site:og_default_image": "/media/og.png",
    "site:title_separator": "—",
  },
} as const

async function patch(
  app: Awaited<ReturnType<typeof openAuthApp>>["app"],
  cookie: string,
  body: unknown,
) {
  return call(app, "/wa-api/options", { method: "PATCH", cookie, body })
}

await describeEachTarget("admin settings API", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("round-trips every settings page and rejects invalid values", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    await openRegistration(db, "subscriber")
    const editor = await signUp(app, "editor@example.com")
    await db.all("UPDATE user SET role = 'editor' WHERE email = ?", ["editor@example.com"])

    for (const [page, values] of Object.entries(PAGE_KEYS)) {
      const saved = await patch(app, admin, values)
      expect(saved.status, page).toBe(200)
      expect((await json<Envelope>(saved)).data, page).toEqual(values)
    }

    const all = await call(app, "/wa-api/options", { cookie: admin })
    const stored = (await json<Envelope>(all)).data
    for (const values of Object.values(PAGE_KEYS)) expect(stored).toMatchObject(values)

    const format = await patch(app, admin, { "site:default_post_format": "nope" })
    expect(format.status).toBe(422)
    expect((await json<Envelope>(format)).error?.code).toBe("VALIDATION_ERROR")

    const range = await patch(app, admin, { "site:posts_per_page": 0 })
    expect(range.status).toBe(422)

    const depth = await patch(app, admin, { "site:thread_comments_depth": 11 })
    expect(depth.status).toBe(422)

    const evalCsp = await patch(app, admin, { "site:csp_extra_script-src": "'unsafe-eval'" })
    expect(evalCsp.status).toBe(422)

    const unknown = await patch(app, admin, { "site:not_a_setting": "x" })
    expect(unknown.status).toBe(422)

    expect((await patch(app, editor, { "site:blogname": "Nope" })).status).toBe(403)

    const allowed = await patch(app, admin, {
      "site:csp_admin_scripts": true,
      "site:csp_extra_script-src": "'unsafe-eval'",
    })
    expect(allowed.status).toBe(200)
  })
})
