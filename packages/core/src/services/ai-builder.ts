// Real AI website builder flow (docs/09 §2.3): the provider turns the brief into a validated
// JSON plan; the server composes valid block JSON from it, validates through `checkDesign`,
// saves the home design, updates site settings and creates draft pages for the planned pages.
import { type BlockNode, newKey } from "@wa/blocks"
import { z } from "zod"
import { can } from "../auth/capabilities.ts"
import { completeChat } from "./ai.ts"
import { loadCollection } from "./collections.ts"
import { parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { createEntry } from "./entries.ts"
import { addMenuItem } from "./menu-items.ts"
import { getMenuLocations, setMenuLocations } from "./menu-locations.ts"
import { createMenu, listMenus, MENU_CAPABILITY } from "./menus.ts"
import { setOptions } from "./options.ts"
import { checkDesign, saveSiteDesign } from "./site-design.ts"

const HEX = /^#[0-9a-f]{6}$/i

const paletteSchema = z.object({
  background: z.string().regex(HEX),
  text: z.string().regex(HEX),
  accent: z.string().regex(HEX),
  muted: z.string().regex(HEX),
})

const sectionSchema = z.object({
  heading: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(800),
  items: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(80),
        text: z.string().trim().min(1).max(300),
      }),
    )
    .max(6)
    .optional(),
})

export const builderPlanSchema = z.object({
  title: z.string().trim().min(1).max(120),
  tagline: z.string().trim().min(1).max(240),
  location: z.string().trim().max(120).optional(),
  palette: paletteSchema,
  hero: z.object({
    heading: z.string().trim().min(1).max(160),
    subheading: z.string().trim().min(1).max(500),
  }),
  sections: z.array(sectionSchema).min(1).max(4),
  pages: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(100),
        body: z.string().trim().min(1).max(2000),
      }),
    )
    .max(4)
    .optional(),
})

export type BuilderPlan = z.infer<typeof builderPlanSchema>

export const builderBriefSchema = z.object({
  brief: z.string().trim().min(1).max(8000),
  locale: z.string().trim().min(2).max(35).optional(),
})

export const builderBuildSchema = z.object({
  brief: z.string().trim().min(1).max(8000),
  locale: z.string().trim().min(2).max(35).optional(),
  plan: builderPlanSchema.optional(),
})

export interface BuilderPlanResult {
  plan: BuilderPlan
  model: string
  fallback: boolean
}

export interface BuilderBuildResult extends BuilderPlanResult {
  design: { id: string | null; revision: number; content: BlockNode[] }
  pages: { id: string; title: string; slug: string }[]
  menu: { id: string; label: string; items: number } | null
  steps: string[]
}

export const BUILDER_STEPS = [
  "Planned your site",
  "Applied button styles",
  "Applied fonts",
  "Applied color theme",
  "Created initial layout and pages",
  "Applied images",
  "Site build complete",
]

/** Extracts a JSON object from a provider reply, tolerating fences and surrounding prose. */
export function parsePlanJson(raw: string): unknown {
  const trimmed = raw.trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  const candidates = [fenced?.[1]?.trim(), trimmed]
  const start = trimmed.indexOf("{")
  const end = trimmed.lastIndexOf("}")
  if (start >= 0 && end > start) candidates.push(trimmed.slice(start, end + 1))
  for (const candidate of candidates) {
    if (!candidate) continue
    try {
      return JSON.parse(candidate)
    } catch {
      // try the next candidate
    }
  }
  return null
}

function languageName(locale: string | undefined): string {
  const code = locale?.toLowerCase() ?? "en"
  if (code.startsWith("tr")) return "Turkish"
  if (code.startsWith("en")) return "English"
  return code
}

function planSystemPrompt(locale: string | undefined): string {
  return [
    "You are the WordAstro AI website builder planner.",
    "Return ONLY one valid JSON object (no markdown fences, no commentary) with this exact shape:",
    '{"title":string,"tagline":string,"location":string,"palette":{"background":"#rrggbb","text":"#rrggbb","accent":"#rrggbb","muted":"#rrggbb"},"hero":{"heading":string,"subheading":string},"sections":[{"heading":string,"body":string,"items":[{"title":string,"text":string}]}],"pages":[{"title":string,"body":string}]}',
    "Requirements: set a concrete site title and tagline from the brief; choose an accessible 4-color palette (dark text on light background, accent color); write a strong hero heading and subheading; write 2 or 3 sections with 3 short items each where useful; suggest up to 3 extra pages with short markdown bodies; never use lorem ipsum, HTML or placeholders.",
    `Write all user-visible text in ${languageName(locale)}.`,
  ].join(" ")
}

/** Deterministic safe plan when the provider reply is not valid JSON after two attempts. */
export function fallbackPlan(brief: string): BuilderPlan {
  const clean = brief.replace(/\s+/g, " ").trim()
  const title =
    clean
      .split(/[.!?\n]/)[0]
      ?.slice(0, 60)
      .trim() || "New site"
  return {
    title,
    tagline: clean.slice(0, 180) || title,
    location: "",
    palette: {
      background: "#f8f6f1",
      text: "#1f2421",
      accent: "#2f6b4f",
      muted: "#6b7280",
    },
    hero: {
      heading: title,
      subheading: clean.slice(0, 280) || title,
    },
    sections: [
      {
        heading: "What we offer",
        body: "Summarize the main services or highlights for visitors here.",
        items: [
          { title: "Service one", text: "Describe the first service in one sentence." },
          { title: "Service two", text: "Describe the second service in one sentence." },
          { title: "Service three", text: "Describe the third service in one sentence." },
        ],
      },
    ],
    pages: [],
  }
}

/** Asks the provider for a plan (one retry), falling back to a safe plan on invalid JSON. */
export async function planSite(
  ctx: ServiceContext,
  input: z.input<typeof builderBriefSchema>,
): Promise<BuilderPlanResult> {
  requireCan(ctx, "ai:build")
  const data = parseInput(builderBriefSchema, input)
  const messages: { role: "user" | "assistant"; content: string }[] = [
    { role: "user", content: data.brief },
  ]
  let model = ""
  let lastProblem = ""
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const reply = await completeChat(ctx, {
      system: planSystemPrompt(data.locale),
      messages,
      maxTokens: 2048,
    })
    model = reply.model
    const parsed = builderPlanSchema.safeParse(parsePlanJson(reply.message))
    if (parsed.success) return { plan: parsed.data, model, fallback: false }
    lastProblem = parsed.error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ")
    messages.push(
      { role: "assistant", content: reply.message },
      {
        role: "user",
        content: `That was not valid for the plan schema (${lastProblem}). Reply with ONLY the corrected JSON object.`,
      },
    )
  }
  if (!model) model = "fallback"
  return { plan: fallbackPlan(data.brief), model, fallback: true }
}

const rich = (text: string) => ({ spans: [{ text }] })

function block(
  type: string,
  attrs: Record<string, unknown>,
  className: string,
  children?: BlockNode[],
  style?: BlockNode["style"],
): BlockNode {
  return {
    _type: type,
    _key: newKey(),
    _version: 1,
    attrs,
    className,
    ...(children ? { children } : {}),
    ...(style ? { style } : {}),
  }
}

/** Composes a validated-ready home block tree from a plan (docs/07 block format). */
export function designFromPlan(plan: BuilderPlan): BlockNode[] {
  const { palette } = plan
  const header = block(
    "core/group",
    { tagName: "div" },
    "flex flex-col gap-3 border-b border-current pb-5 text-[18px] sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:pb-8 sm:text-[20px] md:pb-[54px] md:text-[23px]",
    [
      block("core/paragraph", { text: rich(plan.title) }, ""),
      block(
        "core/navigation",
        { menuRef: "primary", overlayMenu: "mobile" },
        "text-[17px] sm:text-[18px] md:text-[19px]",
      ),
    ],
  )
  const cover = block(
    "core/cover",
    { url: "/samples/home-cover.webp", alt: "", overlayColor: palette.accent, dimRatio: 60 },
    "flex min-h-[520px] flex-col px-5 pt-6 pb-8 font-serif sm:min-h-[600px] sm:px-8 sm:pt-10 sm:pb-10 md:min-h-[680px] md:px-[54px] md:pt-[60px] md:pb-[44px]",
    [
      header,
      block(
        "core/heading",
        { level: 1, text: rich(plan.hero.heading) },
        "mx-auto mt-10 max-w-[720px] text-center text-[44px] leading-[0.98] font-bold sm:mt-auto sm:text-[64px] md:text-[84px]",
      ),
      block(
        "core/paragraph",
        { text: rich(plan.hero.subheading) },
        "mx-auto mt-6 max-w-[560px] text-center text-[16px] leading-[1.55] sm:mt-8 sm:text-[17px] md:text-[18px]",
      ),
    ],
    { color: { text: palette.text } },
  )
  const sections = plan.sections.map((section) => {
    const children: BlockNode[] = [
      block(
        "core/heading",
        { level: 2, text: rich(section.heading) },
        "font-serif text-[32px] font-bold sm:text-[40px] md:text-[48px]",
        undefined,
        { color: { text: palette.accent } },
      ),
      block(
        "core/paragraph",
        { text: rich(section.body) },
        "max-w-[680px] font-serif text-[16px] leading-[1.55] sm:text-[17px] md:text-[18px]",
      ),
    ]
    if (section.items?.length) {
      children.push(
        block(
          "core/group",
          { tagName: "div" },
          "grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3 md:gap-[27px]",
          section.items.map((item) =>
            block(
              "core/group",
              { tagName: "div" },
              "flex flex-col gap-2 border border-current p-5 sm:p-6",
              [
                block(
                  "core/heading",
                  { level: 3, text: rich(item.title) },
                  "font-serif text-[22px] font-bold sm:text-[26px]",
                  undefined,
                  { color: { text: palette.accent } },
                ),
                block(
                  "core/paragraph",
                  { text: rich(item.text) },
                  "font-serif text-[16px] leading-[1.55]",
                ),
              ],
            ),
          ),
        ),
      )
    }
    return block(
      "core/group",
      { tagName: "div" },
      "flex flex-col gap-6 px-4 pt-10 pb-12 sm:gap-8 sm:px-6 sm:pt-14 sm:pb-16 md:px-[10px] md:pt-[50px] md:pb-[80px]",
      children,
      { color: { text: palette.text, background: palette.background } },
    )
  })
  return [cover, ...sections]
}

/** Plans (unless `plan` is given), builds the design, saves it and updates site settings. */
export async function buildSite(
  ctx: ServiceContext,
  input: z.input<typeof builderBuildSchema>,
): Promise<BuilderBuildResult> {
  requireCan(ctx, "ai:build")
  requireCan(ctx, "theme:edit_styles")
  requireCan(ctx, "settings:manage")
  const data = parseInput(builderBuildSchema, input)
  const result: BuilderPlanResult = data.plan
    ? { plan: data.plan, model: "client-plan", fallback: false }
    : await planSite(ctx, { brief: data.brief, ...(data.locale ? { locale: data.locale } : {}) })
  const content = await checkDesign(designFromPlan(result.plan), ctx.platform.db)
  const design = await saveSiteDesign(ctx, { content })
  await setOptions(ctx, {
    "site:blogname": result.plan.title,
    "site:blogdescription": result.plan.tagline,
  })
  const pages: { id: string; title: string; slug: string }[] = []
  if (data.plan?.pages?.length && (await loadCollection(ctx, "pages"))) {
    for (const page of data.plan.pages) {
      try {
        const created = await createEntry(ctx, {
          collection: "pages",
          title: page.title,
          status: "draft",
          contentFormat: "markdown",
          content: page.body,
        })
        pages.push({ id: created.id, title: page.title, slug: created.slug })
      } catch (error) {
        if (!(error instanceof ServiceError)) throw error
      }
    }
  }
  const menu = await buildPrimaryMenu(ctx, pages)
  return {
    plan: result.plan,
    model: result.model,
    fallback: result.fallback,
    design,
    pages,
    menu,
    steps: BUILDER_STEPS,
  }
}

/** Creates and assigns a primary menu with Home and the generated pages, when none is assigned. */
async function buildPrimaryMenu(
  ctx: ServiceContext,
  pages: readonly { title: string; slug: string }[],
): Promise<BuilderBuildResult["menu"]> {
  if (!can(ctx.user, MENU_CAPABILITY)) return null
  const locations = await getMenuLocations(ctx, { locale: "en" })
  if (locations.locations.find((item) => item.location === "primary")?.menuId) return null
  const existing = await listMenus(ctx)
  let name = "primary"
  let suffix = 1
  while (existing.some((row) => row.name === name)) {
    suffix += 1
    name = `primary-${suffix}`
  }
  const menu = await createMenu(ctx, { label: "Primary", name, locale: "en" })
  let items = 0
  await addMenuItem(ctx, menu.id, { kind: "custom", label: "Home", url: "/" })
  items += 1
  for (const page of pages) {
    await addMenuItem(ctx, menu.id, {
      kind: "custom",
      label: page.title,
      url: `/${page.slug}/`,
    })
    items += 1
  }
  await setMenuLocations(ctx, { locale: "en", locations: { primary: menu.id } })
  return { id: menu.id, label: menu.label, items }
}
