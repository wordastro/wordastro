// The sample home design (docs/09 AIB6/AIB8): a cover with the site header, heading and intro,
// then a three-image services grid. Seeded for new sites and used as the pattern default
// ("Reset" in the image Replace menu) and as the canvas when nothing is stored yet.
import type { BlockNode } from "@wa/blocks"

const text = (value: string) => ({ spans: [{ text: value }] })

const block = (
  _type: string,
  _key: string,
  attrs: Record<string, unknown>,
  className?: string,
  children?: BlockNode[],
): BlockNode => ({
  _type,
  _key,
  _version: 1,
  attrs,
  ...(className ? { className } : {}),
  ...(children ? { children } : {}),
})

const paragraph = (key: string, value: string, className?: string) =>
  block("core/paragraph", key, { text: text(value) }, className)
const heading = (key: string, level: number, value: string, className?: string) =>
  block("core/heading", key, { level, text: text(value) }, className)
const group = (key: string, className: string, children: BlockNode[]) =>
  block("core/group", key, { tagName: "div" }, className, children)

const service = (key: string, title: string, body: string) =>
  group(`service-${key}`, "flex flex-col gap-4", [
    block(
      "core/image",
      `service-${key}-image`,
      { url: `/samples/service-${key}.webp`, alt: title, width: 800, height: 800 },
      "overflow-hidden",
    ),
    heading(`service-${key}-title`, 3, title, "mt-6 font-serif text-[32px] font-bold"),
    paragraph(`service-${key}-label`, "Custom", "font-serif text-[17px]"),
    paragraph(`service-${key}-text`, body, "font-serif text-[18px] leading-[1.55]"),
  ])

export const HOME_DESIGN_PATTERN: BlockNode[] = [
  block(
    "core/cover",
    "home-cover",
    { url: "/samples/home-cover.webp", alt: "", overlayColor: "#e8865e", dimRatio: 60 },
    "flex min-h-[820px] flex-col px-[54px] pt-[60px] pb-[44px] font-serif",
    [
      group(
        "home-header",
        "flex items-center justify-between border-b border-current pb-[54px] text-[23px]",
        [
          paragraph("home-site-title", "Ridgeline Breakfast Burritos"),
          group("home-nav", "flex gap-7 text-[19px]", [
            paragraph("home-nav-story", "Story"),
            paragraph("home-nav-wholesale", "Wholesale"),
            paragraph("home-nav-shop", "Shop"),
            paragraph("home-nav-visit", "Visit"),
          ]),
        ],
      ),
      heading(
        "home-title",
        1,
        "Ridgeline Breakfast",
        "mx-auto mt-auto max-w-[620px] text-center text-[124px] leading-[0.95] font-bold",
      ),
      paragraph(
        "home-intro",
        "Fuel early starts in Telluride with fresh, made-to-order breakfast burritos, ready for pickup, online ordering, or wholesale partners.",
        "mx-auto mt-8 max-w-[560px] text-center text-[18px] leading-[1.55]",
      ),
    ],
  ),
  group("home-services", "flex flex-col gap-10 px-[10px] pt-[30px] pb-[80px]", [
    heading("home-services-title", 2, "Services", "font-serif text-[56px] font-bold"),
    group("home-services-grid", "grid grid-cols-3 gap-[27px]", [
      service(
        "pickup",
        "Pickup",
        "Grab your hot burritos at our Telluride counter and get back on the road; orders move quickly.",
      ),
      service(
        "delivery",
        "Delivery",
        "Schedule burrito delivery for offices, crews, or events within the Telluride area, subject to availability and minimum order.",
      ),
      service(
        "wholesale",
        "Wholesale",
        "Partner with us to stock labeled, ready-to-heat burritos for hotels, cafés, groceries, and mountain outfitters across the region.",
      ),
    ]),
  ]),
]
