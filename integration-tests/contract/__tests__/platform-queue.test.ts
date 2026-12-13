import type { QueueJob } from "@wa/platform"
import { afterAll, describe, expect, it } from "vitest"
import { loadContractApps, skipLabel, use } from "../harness.ts"

const apps = await loadContractApps()

async function waitFor(check: () => boolean, timeoutMs = 2000): Promise<void> {
  const started = Date.now()
  while (!check()) {
    if (Date.now() - started > timeoutMs) throw new Error("timeout")
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
}

for (const app of apps) {
  const suite = app.platform ? describe : describe.skip
  suite(`Queue [${app.name}]${skipLabel(app)}`, () => {
    afterAll(() => app.dispose())

    it("consumes a job and deduplicates the idempotency key", async () => {
      const { queue } = use(app)
      const seen: QueueJob[] = []
      const stop = queue.consume((job) => {
        seen.push(job)
      })
      try {
        const first = await queue.send({
          type: "contract",
          payload: { n: 1 },
          idempotencyKey: "contract-idem",
        })
        await waitFor(() => seen.length === 1)
        expect(first.duplicate).toBe(false)
        expect(seen[0]?.payload).toEqual({ n: 1 })

        const second = await queue.send({
          type: "contract",
          payload: { n: 1 },
          idempotencyKey: "contract-idem",
        })
        expect(second.duplicate).toBe(true)
        await new Promise((resolve) => setTimeout(resolve, 50))
        expect(seen).toHaveLength(1)
      } finally {
        stop()
      }
    })
  })
}
