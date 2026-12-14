#!/usr/bin/env bun
// Minimal `wa` CLI: component push and live dev uploads (docs/21 §10.4). Other commands arrive
// with later pieces; this stays dependency-free apart from the component compiler and bundler.
import { devLive, pushFile } from "./push.ts"

interface Parsed {
  command: string | null
  args: string[]
  flags: Record<string, string | boolean>
}

function parse(argv: string[]): Parsed {
  const flags: Record<string, string | boolean> = {}
  const rest: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? ""
    if (arg.startsWith("--")) {
      const [key, inline] = arg.slice(2).split("=", 2)
      if (!key) continue
      if (inline !== undefined) flags[key] = inline
      else if (argv[i + 1] && !argv[i + 1]?.startsWith("--")) {
        flags[key] = argv[++i] ?? ""
      } else flags[key] = true
    } else rest.push(arg)
  }
  const command = rest.length >= 2 ? `${rest[0]} ${rest[1]}` : (rest[0] ?? null)
  const offset = rest[0] === "component" ? 2 : 1
  return { command, args: rest.slice(offset), flags }
}

const help = `Usage:
  wa component push <file.astro> [--name site/Name] [--url URL] [--token TOKEN] [--json]
  wa dev --live [dir] [--url URL] [--token TOKEN]

Environment: WA_URL (default http://localhost:4321), WA_TOKEN (API token with appearance scope).
`

function output(value: unknown, json: boolean): void {
  if (json) console.log(JSON.stringify(value))
  else if (typeof value === "string") console.log(value)
}

export async function main(argv: string[]): Promise<number> {
  const { command, args, flags } = parse(argv)
  if (!command || flags.help || command === "help") {
    console.log(help)
    return 0
  }
  const baseUrl = String(flags.url ?? process.env.WA_URL ?? "http://localhost:4321")
  const token = String(flags.token ?? process.env.WA_TOKEN ?? "")
  const json = Boolean(flags.json)
  if (!token) {
    console.error("Missing API token: pass --token or set WA_TOKEN.")
    return 1
  }
  if (command === "component push") {
    const file = args[0]
    if (!file) {
      console.error("Usage: wa component push <file.astro>")
      return 1
    }
    try {
      const outcome = await pushFile(file, {
        baseUrl,
        token,
        name: typeof flags.name === "string" ? flags.name : undefined,
      })
      if (outcome.status === "needs-deploy") {
        if (json)
          output(
            { ok: true, status: "needs-deploy", name: outcome.name, errors: outcome.errors },
            true,
          )
        else {
          console.log(
            `Needs deploy (D): ${outcome.name} is outside the template subset and only works as a deployed component.`,
          )
          for (const error of outcome.errors)
            console.log(`${file}:${error.line}:${error.column} ${error.message}`)
        }
        return 0
      }
      if (json) output(outcome, true)
      else
        console.log(
          `${outcome.unchanged ? "Unchanged" : `Pushed v${outcome.component.version}`}: ${outcome.component.name} (${outcome.component.hash})`,
        )
      return 0
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (json) output({ ok: false, error: { message } }, true)
      else console.error(message)
      return 1
    }
  }
  if (command === "dev" && flags.live) {
    const dir = args[0] ?? "src/components"
    let stopped = false
    process.on("SIGINT", () => {
      stopped = true
    })
    process.on("SIGTERM", () => {
      stopped = true
    })
    try {
      await devLive(
        dir,
        {
          baseUrl,
          token,
          intervalMs: Number(flags.interval ?? 500),
          once: Boolean(flags.once),
          log: (line) => {
            if (json) console.log(JSON.stringify({ ok: true, event: "log", line }))
            else console.log(line)
          },
        },
        () => stopped,
      )
      return 0
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error))
      return 1
    }
  }
  console.error(`Unknown command: ${String(command)}\n\n${help}`)
  return 1
}

const isEntry = process.argv[1]?.endsWith("cli.ts") || process.argv[1]?.endsWith("cli.js")
if (isEntry) {
  process.exitCode = await main(process.argv.slice(2))
}
