import { type ClassValue, clsx } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// Custom admin font sizes share the `text-` prefix with colours; teach the merge
// which ones are sizes so `text-primary-foreground` is not dropped next to them.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": ["text-admin", "text-admin-xs", "text-admin-lg", "text-admin-title"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
