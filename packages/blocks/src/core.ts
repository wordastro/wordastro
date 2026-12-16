// The core blocks (docs/07 §5) and a registry preloaded with them.

import auth from "./auth/schema.ts"
import cover from "./cover/schema.ts"
import { type BlockDefinition, createRegistry } from "./define.ts"
import form from "./form/schema.ts"
import group from "./group/schema.ts"
import heading from "./heading/schema.ts"
import html from "./html/schema.ts"
import image from "./image/schema.ts"
import list from "./list/schema.ts"
import listItem from "./list-item/schema.ts"
import missing from "./missing/schema.ts"
import navigation from "./navigation/schema.ts"
import paragraph from "./paragraph/schema.ts"
import quote from "./quote/schema.ts"
import ref from "./ref/schema.ts"

export const coreBlocks: BlockDefinition[] = [
  paragraph,
  heading,
  navigation,
  list,
  listItem,
  quote,
  image,
  group,
  cover,
  html,
  form,
  auth,
  ref,
  missing,
]

/** A fresh registry with the core blocks; plugins register theirs on top. */
export const createCoreRegistry = () => createRegistry(coreBlocks)
