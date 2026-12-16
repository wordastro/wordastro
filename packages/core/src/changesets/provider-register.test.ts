import type { Platform } from "@wa/platform"
import { describe, expect, it } from "vitest"
import type { ServiceContext } from "../services/context.ts"
import { proposeProviderRegister } from "./provider-register.ts"

const ctx = {
  platform: {} as Platform,
  user: { id: "admin-1", role: "administrator", capabilities: new Set(["settings:manage"]) },
  hooks: {},
  providers: {},
  origin: { source: "api" },
} as unknown as ServiceContext

const payload = {
  pluginId: "core-custom",
  contract: "email@1",
  endpoint: "https://provider.example.com",
  secretRef: "REMOTE_PROVIDER_SECRET",
}

describe("proposeProviderRegister", () => {
  it.each(["core-mailer", "core-log-mailer", "core-custom"])(
    "rejects reserved provider id %s",
    async (pluginId) => {
      const error = await proposeProviderRegister(ctx, { ...payload, pluginId }, "user").catch(
        (reason) => reason,
      )
      expect(error).toMatchObject({
        status: 422,
        code: "VALIDATION_ERROR",
        message: "Provider id is reserved",
      })
    },
  )
})
