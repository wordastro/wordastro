import { fileURLToPath } from "node:url"
import { test as base } from "@playwright/test"

// One signed-in admin per profile, saved by admin.setup.ts. Specs that only need an admin
// reuse it, so the suite stays under the per-IP sign-in rate limit.
export function adminStateFile(profile: string): string {
  return fileURLToPath(new URL(`../../.e2e/auth/${profile}.json`, import.meta.url))
}

export const test = base.extend({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright fixtures must destructure their arguments
  storageState: async ({}, use, testInfo) => use(adminStateFile(testInfo.project.name)),
})

export { expect } from "@playwright/test"
