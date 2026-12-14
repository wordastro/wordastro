// The sample home design (docs/09 AIB6/AIB8): a cover with the site header, navigation block,
// heading and intro, then a three-image services grid. Seeded for new sites and used as the
// pattern default ("Reset" in the image Replace menu) and as the canvas when nothing is stored
// yet. Classes follow the mobile-first breakpoints sm/md/lg (docs/07 Responsive).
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
  group(`service-${key}`, "flex flex-col gap-3 sm:gap-4", [
    block(
      "core/image",
      `service-${key}-image`,
      { url: `/samples/service-${key}.webp`, alt: title, width: 800, height: 800 },
      "overflow-hidden",
    ),
    heading(
      `service-${key}-title`,
      3,
      title,
      "mt-4 font-serif text-[24px] font-bold sm:mt-6 sm:text-[28px] md:text-[32px]",
    ),
    paragraph(
      `service-${key}-label`,
      "Custom",
      "font-serif text-[15px] sm:text-[16px] md:text-[17px]",
    ),
    paragraph(
      `service-${key}-text`,
      body,
      "font-serif text-[16px] leading-[1.55] sm:text-[17px] md:text-[18px]",
    ),
  ])

export const HOME_DESIGN_PATTERN: BlockNode[] = [
  block(
    "core/cover",
    "home-cover",
    { url: "/samples/home-cover.webp", alt: "", overlayColor: "#e8865e", dimRatio: 60 },
    "flex min-h-[640px] flex-col px-5 pt-6 pb-8 font-serif sm:min-h-[720px] sm:px-8 sm:pt-10 sm:pb-10 md:min-h-[820px] md:px-[54px] md:pt-[60px] md:pb-[44px]",
    [
      group(
        "home-header",
        "flex flex-col gap-3 border-b border-current pb-5 text-[18px] sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:pb-8 sm:text-[20px] md:pb-[54px] md:text-[23px]",
        [
          paragraph("home-site-title", "Ridgeline Breakfast Burritos"),
          block(
            "core/navigation",
            "home-nav",
            { menuRef: "primary", overlayMenu: "mobile" },
            "text-[17px] sm:text-[18px] md:text-[19px]",
          ),
        ],
      ),
      heading(
        "home-title",
        1,
        "Ridgeline Breakfast",
        "mx-auto mt-10 max-w-[620px] text-center text-[52px] leading-[0.95] font-bold sm:mt-auto sm:text-[76px] md:text-[100px] lg:text-[124px]",
      ),
      paragraph(
        "home-intro",
        "Fuel early starts in Telluride with fresh, made-to-order breakfast burritos, ready for pickup, online ordering, or wholesale partners.",
        "mx-auto mt-6 max-w-[560px] text-center text-[16px] leading-[1.55] sm:mt-8 sm:text-[17px] md:text-[18px]",
      ),
    ],
  ),
  group(
    "home-services",
    "flex flex-col gap-8 px-4 pt-8 pb-12 sm:gap-10 sm:px-6 sm:pt-10 sm:pb-16 md:px-[10px] md:pt-[30px] md:pb-[80px]",
    [
      heading(
        "home-services-title",
        2,
        "Services",
        "font-serif text-[36px] font-bold sm:text-[44px] md:text-[56px]",
      ),
      group(
        "home-services-grid",
        "grid grid-cols-1 gap-8 sm:grid-cols-2 sm:gap-6 md:grid-cols-3 md:gap-[27px]",
        [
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
        ],
      ),
    ],
  ),
]
