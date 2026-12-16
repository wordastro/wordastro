// Widgets save helpers: one atomic PUT for every area and a fresh revision read for Overwrite.
export interface SaveArea {
  name: string
  revision: number
  blocks: unknown
}
export interface SaveOutcome {
  kind: "success" | "conflict" | "error"
  message: string | null
  rows: { name: string; revision: number }[]
}

export async function saveWidgetAreas(areas: readonly SaveArea[]): Promise<SaveOutcome> {
  try {
    const response = await fetch("/wa-api/widget-areas", {
      method: "PUT",
      headers: { "content-type": "application/json", "X-WA-Request": "1" },
      body: JSON.stringify({
        areas: Object.fromEntries(areas.map((area) => [area.name, area.blocks])),
        revisions: Object.fromEntries(areas.map((area) => [area.name, area.revision])),
      }),
    })
    const body = await response.json().catch(() => null)
    if (response.status === 409) {
      return { kind: "conflict", message: body?.error?.message ?? null, rows: [] }
    }
    if (!response.ok || !body?.success) {
      return { kind: "error", message: body?.error?.message ?? null, rows: [] }
    }
    return {
      kind: "success",
      message: null,
      rows: body.data as { name: string; revision: number }[],
    }
  } catch {
    return { kind: "error", message: null, rows: [] }
  }
}

export async function fetchWidgetRevisions(): Promise<Map<string, number>> {
  try {
    const response = await fetch("/wa-api/widget-areas")
    const body = await response.json().catch(() => null)
    if (!response.ok || !body?.success) return new Map()
    return new Map(
      (body.data as { name: string; revision: number }[]).map((row) => [row.name, row.revision]),
    )
  } catch {
    return new Map()
  }
}
