import { defineLiveCollection } from "astro:content"
import { waLoader } from "@wa/content/loader"
// Points @wa/content at the shared platform.
import "@/lib/wa"

export const collections = {
  // Every DB collection in one live collection, selected with `type` (docs/05 §1).
  wa: defineLiveCollection({ loader: waLoader() }),
}
