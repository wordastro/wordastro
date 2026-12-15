import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import { componentName, devLive, preparePush, pushFile } from "./push.ts"

const dirs: string[] = []
function temp(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "wa-cli-"))
  dirs.push(dir)
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content)
  return dir
}

afterEach(() => {
  vi.unstubAllGlobals()
  while (dirs.length) rmSync(dirs.pop() ?? "", { recursive: true, force: true })
})

const response = (body: unknown, status = 201) => new Response(JSON.stringify(body), { status })

describe("component name", () => {
  it("derives site/ and theme/ names and validates overrides", () => {
    expect(componentName("apps/web/src/components/Card.astro")).toBe("site/Card")
    expect(componentName("themes/twentyfive/components/Card.astro")).toBe("theme/Card")
    expect(componentName("x.astro", "site/Price")).toBe("site/Price")
    expect(() => componentName("x.astro", "core/Nope")).toThrow(/theme\/<Name>/)
  })
})

describe("component push preparation", () => {
  it("compiles a template document and builds its Svelte island asset", async () => {
    const dir = temp({
      "Counter.svelte": `<script>let { start = 0 } = $props()</script><button>{start}</button>`,
      "Widget.astro": `---
import Counter from "./Counter.svelte"
interface Props { title: string }
const { title } = Astro.props
---
<section><h2>{title}</h2><Counter client:load start={2} /></section>`,
    })
    const prepared = await preparePush(join(dir, "Widget.astro"))
    if (prepared.status !== "ready") throw new Error("expected ready template")
    expect(prepared.name).toBe("site/Widget")
    expect(prepared.document.props).toEqual([{ name: "title", type: "string", required: true }])
    expect(prepared.assets.map((asset) => asset.path)).toEqual(["islands/site-Counter.js"])
    expect(prepared.assets[0]?.content).toContain("site/Counter")
    expect(prepared.assets[0]?.content).not.toContain("svelte/internal")
    expect(prepared.assets[0]?.content.length).toBeGreaterThan(1000)
  })

  it("returns needs-deploy for Astro outside the template subset", async () => {
    const dir = temp({
      "Deployed.astro": `---\nconst n = Math.random()\n---\n<p>{n}</p>`,
    })
    const prepared = await preparePush(join(dir, "Deployed.astro"))
    expect(prepared.status).toBe("needs-deploy")
    if (prepared.status === "needs-deploy") expect(prepared.errors.length).toBeGreaterThan(0)
  })

  it("uploads the document and assets with the API token", async () => {
    const dir = temp({
      "Snippet.astro": `---\ninterface Props { title: string }\nconst { title } = Astro.props\n---\n<h2>{title}</h2>`,
    })
    const fetchMock = vi.fn(async () =>
      response({
        success: true,
        data: {
          component: { name: "site/Snippet", label: "Snippet", version: 1, hash: "abc123abc123" },
          unchanged: false,
        },
      }),
    )
    vi.stubGlobal("fetch", fetchMock)
    const outcome = await pushFile(join(dir, "Snippet.astro"), {
      baseUrl: "http://site.test/",
      token: "wa_test",
    })
    expect(outcome).toMatchObject({ status: "pushed", unchanged: false })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("http://site.test/wa-api/components")
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer wa_test")
    const body = JSON.parse(String(init.body)) as {
      name: string
      document: { version: number }
      source: string
    }
    expect(body.name).toBe("site/Snippet")
    expect(body.document.version).toBe(1)
    expect(body.source).toContain("interface Props")
  })
})

describe("wa dev --live", () => {
  it("pushes each changed component once", async () => {
    const dir = temp({
      "A.astro": `---\ninterface Props { title: string }\nconst { title } = Astro.props\n---\n<h1>{title}</h1>`,
      "B.astro": `---\ninterface Props { text: string }\nconst { text } = Astro.props\n---\n<p>{text}</p>`,
    })
    const fetchMock = vi.fn(async () =>
      response({
        success: true,
        data: {
          component: { name: "site/A", label: "A", version: 1, hash: "abc123abc123" },
          unchanged: false,
        },
      }),
    )
    vi.stubGlobal("fetch", fetchMock)
    const lines: string[] = []
    await devLive(
      dir,
      {
        baseUrl: "http://site.test",
        token: "wa_test",
        once: true,
        log: (line) => lines.push(line),
      },
      () => false,
    )
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(lines.filter((line) => line.startsWith("Pushed v1"))).toHaveLength(2)
  })
})
