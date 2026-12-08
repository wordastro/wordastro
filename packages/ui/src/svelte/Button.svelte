<script lang="ts">
import { cva, type VariantProps } from "class-variance-authority"
import type { Snippet } from "svelte"
import { cn } from "../lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md font-medium transition-colors outline-none select-none focus-visible:outline-1 focus-visible:outline-offset-0 focus-visible:outline-transparent disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // wa: primary 3858e9, hover 2145e6, disabled 8a8a8a/e2e2e2, 0 0 0 2px focus
        default:
          "border border-transparent bg-primary text-primary-foreground hover:bg-wa-primary-hover focus-visible:shadow-wa-focus-primary disabled:border-wa-disabled-bg disabled:bg-wa-disabled-bg disabled:text-wa-disabled",
        // wa: link-delete cc1818, hover a91414, 400
        destructive:
          "text-wa-link-delete hover:text-wa-link-delete-hover disabled:text-wa-disabled",
        // wa: white surface, primary border/text, hover 183ad6 + accent %4
        outline:
          "border border-primary bg-card text-primary hover:border-wa-primary-strong hover:bg-accent hover:text-wa-primary-strong focus-visible:shadow-wa-focus disabled:border-wa-disabled-border disabled:text-wa-disabled",
        secondary:
          "border border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80 focus-visible:shadow-wa-focus",
        ghost:
          "border border-transparent text-foreground hover:bg-accent focus-visible:shadow-wa-focus disabled:text-wa-disabled",
        link: "text-primary hover:text-wa-link-hover disabled:text-wa-disabled",
      },
      size: {
        // wa: 32px, 13px, 0 12px
        default: "h-8 gap-1.5 px-3 text-admin leading-wa-control",
        // wa: 24px, 11px, 0 8px
        sm: "h-6 gap-1 px-2 text-admin-xs leading-wa-control-sm",
        // wa: 40px, 13px, 0 16px
        lg: "h-10 gap-1.5 px-4 text-admin leading-wa-control-lg",
        icon: "size-8",
        "icon-sm": "size-6",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
)

type Props = VariantProps<typeof buttonVariants> & {
  class?: string
  href?: string
  children?: Snippet
  [key: string]: unknown
}

let {
  variant = "default",
  size = "default",
  class: klass = "",
  href,
  children,
  ...rest
}: Props = $props()

const tag = $derived(href ? "a" : "button")
// wa: link/link-delete 16px yüksek, padding 0, 400; odak 2px primary
const bare = $derived(variant === "link" || variant === "destructive")
</script>

<svelte:element
  this={tag}
  data-slot="button"
  data-variant={variant}
  data-size={size}
  {href}
  class={cn(
    buttonVariants({ variant, size }),
    bare && "h-auto border-0 bg-transparent p-0 font-normal focus-visible:rounded-sm focus-visible:shadow-wa-focus",
    klass,
  )}
  {...rest}
>
  {@render children?.()}
</svelte:element>
