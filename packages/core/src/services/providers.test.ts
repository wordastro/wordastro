import type { Platform } from "@wa/platform"
import { describe, expect, it } from "vitest"
import { HookEngine } from "../hooks/engine.ts"
import { AI_TOOLS, callTool } from "./ai-tools.ts"
import type { ServiceContext } from "./context.ts"
import { describeProvider, listProviders } from "./providers.ts"

function fakeContext(optionValue: unknown = "core-mailer"): ServiceContext {
  const row = [{ value: optionValue }]
  const platform = {
    db: {
      client: {
        select: () => ({
          from: () => ({
            where: () => ({
              limit: async () => row,
            }),
          }),
        }),
      },
    },
  } as unknown as Platform
  return {
    platform,
    hooks: new HookEngine(),
    user: { id: "u1", role: "administrator", capabilities: new Set(["settings:manage"]) },
    providers: {} as ServiceContext["providers"],
    origin: { source: "api" },
  }
}

describe("provider services", () => {
  it("lists contracts with mode, operations, providers and the active provider", async () => {
    const list = await listProviders(fakeContext())
    expect(list).toEqual([
      {
        ref: "email@1",
        mode: "exclusive",
        failMode: "closed",
        operations: ["send"],
        providers: ["core-mailer", "core-log-mailer"],
        active: "core-mailer",
      },
    ])
  })

  it("describes operation input and output JSON schemas", async () => {
    const description = await describeProvider(fakeContext(), "email@1")
    expect(description.ref).toBe("email@1")
    expect(description.providers).toEqual(["core-mailer", "core-log-mailer"])
    expect(description.operations.send?.input.type).toBe("object")
    expect(description.operations.send?.output).toMatchObject({
      type: "object",
      properties: { id: { type: "string" } },
    })
  })

  it("rejects an unsupported contract with CONTRACT_VERSION_UNSUPPORTED", async () => {
    await expect(describeProvider(fakeContext(), "email@9")).rejects.toMatchObject({
      status: 404,
      code: "CONTRACT_VERSION_UNSUPPORTED",
    })
  })

  it("exposes read-only providers AI tools without a selection tool", async () => {
    const names = AI_TOOLS.map((tool) => tool.name)
    expect(names).toContain("providers.list")
    expect(names).toContain("providers.describe")
    expect(names.some((name) => name.startsWith("providers.") && name.includes("select"))).toBe(
      false,
    )
    const listed = await callTool(fakeContext(), "providers.list", {})
    expect(listed).toEqual([
      {
        ref: "email@1",
        mode: "exclusive",
        failMode: "closed",
        operations: ["send"],
        providers: ["core-mailer", "core-log-mailer"],
        active: "core-mailer",
      },
    ])
    const described = (await callTool(fakeContext(), "providers.describe", {
      contract: "email@1",
    })) as { operations: Record<string, unknown> }
    expect(Object.keys(described.operations)).toEqual(["send"])
  })
})
