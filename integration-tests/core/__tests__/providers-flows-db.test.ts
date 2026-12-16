import {
  type ContractDefinition,
  createProviderRegistry,
  drainOutbox,
  flowDefinitionSchema,
  startFlow,
} from "@wa/core"
import { migrate, options } from "@wa/db"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb, testPlatform } from "../../helpers"

const passthrough = {
  safeParse: (value: unknown) => ({ success: true as const, data: value }),
}

const flowContract = {
  id: "fake",
  version: 1,
  mode: "exclusive",
  failMode: "closed",
  operations: Object.fromEntries(
    ["charge", "render", "send", "void", "refund"].map((name) => [
      name,
      { input: passthrough, output: passthrough },
    ]),
  ),
} as unknown as ContractDefinition

const definition = flowDefinitionSchema.parse({
  flow: "rental.confirm@1",
  on: "booking.confirmed",
  steps: [
    {
      call: "fake.charge",
      input: { amount: "$.deposit" },
      compensate: "fake.refund",
    },
    { call: "fake.render", input: { template: "$.template" }, compensate: "fake.void" },
    { call: "fake.send", input: { template: "booking-confirmed" } },
  ],
})

interface Calls {
  charge: number
  render: number
  send: number
  refund: number
}

function setup(
  platform: ReturnType<typeof testPlatform>["platform"],
  calls: Calls,
  fail: {
    render?: boolean
    refund?: boolean
  },
) {
  const registry = createProviderRegistry({
    contracts: [flowContract],
    log: { warn() {} },
  })
  registry.register("fake@1", "fake", {
    async charge(input) {
      calls.charge += 1
      const amount = (input as { amount: number }).amount
      return { chargeId: `ch-${amount}` }
    },
    async render() {
      calls.render += 1
      if (fail.render) throw new Error("render failed")
      return { docId: "doc-1" }
    },
    async send() {
      calls.send += 1
      return { messageId: "msg-1" }
    },
    async void() {
      return { voided: true }
    },
    async refund() {
      calls.refund += 1
      if (fail.refund) throw new Error("refund failed")
      return { refunded: true }
    },
  })
  return registry
}

async function drainUntilIdle(
  platform: ReturnType<typeof testPlatform>["platform"],
  registry: ReturnType<typeof createProviderRegistry>,
) {
  let clock = new Date(Date.now() + 60_000)
  for (let turn = 0; turn < 60; turn += 1) {
    const result = await drainOutbox(platform, { now: clock, workerId: "test", registry })
    if (result.done + result.retried + result.failed === 0) return
    clock = new Date(clock.getTime() + 6 * 60 * 60_000)
  }
  throw new Error("flow did not settle")
}

await describeEachTarget("provider flows", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("runs a three-step flow to done with results", async () => {
    db = await open()
    await migrate(db.database)
    const { platform } = testPlatform(db)
    const calls = { charge: 0, render: 0, send: 0, refund: 0 }
    const registry = setup(platform, calls, {})
    await db.database.client
      .insert(options)
      .values({ key: "provider:fake@1", value: "fake", autoload: true })
    const started = await startFlow(
      platform,
      definition,
      { deposit: 42, template: "contract" },
      "evt-happy",
    )
    expect(started.status).toBe("running")
    expect(started.step).toBe(0)
    await drainUntilIdle(platform, registry)
    const [flow] = await db.all("SELECT status, step, data FROM provider_flows WHERE id = ?", [
      "rental.confirm@1:evt-happy",
    ])
    expect(flow?.status).toBe("done")
    expect(calls).toEqual({ charge: 1, render: 1, send: 1, refund: 0 })
    const data = JSON.parse(String(flow?.data))
    expect(data.results).toEqual({
      0: { chargeId: "ch-42" },
      1: { docId: "doc-1" },
      2: { messageId: "msg-1" },
    })
  })

  it("returns the same flow for a repeated event id", async () => {
    db = await open()
    await migrate(db.database)
    const { platform } = testPlatform(db)
    const calls = { charge: 0, render: 0, send: 0, refund: 0 }
    setup(platform, calls, {})
    const first = await startFlow(platform, definition, { deposit: 10, template: "a" }, "evt-dup")
    const second = await startFlow(platform, definition, { deposit: 10, template: "a" }, "evt-dup")
    expect(second.id).toBe(first.id)
    const flows = await db.all("SELECT id FROM provider_flows")
    const jobs = await db.all("SELECT id FROM jobs")
    expect(flows).toHaveLength(1)
    expect(jobs).toHaveLength(1)
  })

  it("runs two flows for the same event id independently", async () => {
    db = await open()
    await migrate(db.database)
    const { platform } = testPlatform(db)
    const calls = { charge: 0, render: 0, send: 0, refund: 0 }
    const registry = setup(platform, calls, {})
    await db.database.client
      .insert(options)
      .values({ key: "provider:fake@1", value: "fake", autoload: true })
    const notify = flowDefinitionSchema.parse({
      flow: "notify.owner@1",
      on: "booking.confirmed",
      steps: [{ call: "fake.send", input: { template: "owner-notified" } }],
    })
    const first = await startFlow(
      platform,
      definition,
      { deposit: 5, template: "contract" },
      "evt-shared",
    )
    const second = await startFlow(platform, notify, { template: "owner" }, "evt-shared")
    expect(first.id).toBe("rental.confirm@1:evt-shared")
    expect(second.id).toBe("notify.owner@1:evt-shared")
    await drainUntilIdle(platform, registry)
    const flows = await db.all("SELECT id, status FROM provider_flows ORDER BY id")
    expect(flows).toEqual([
      { id: "notify.owner@1:evt-shared", status: "done" },
      { id: "rental.confirm@1:evt-shared", status: "done" },
    ])
    expect(calls).toEqual({ charge: 1, render: 1, send: 2, refund: 0 })
  })

  it("compensates earlier steps once after five failures and ends failed", async () => {
    db = await open()
    await migrate(db.database)
    const { platform } = testPlatform(db)
    const calls = { charge: 0, render: 0, send: 0, refund: 0 }
    const registry = setup(platform, calls, { render: true })
    await db.database.client
      .insert(options)
      .values({ key: "provider:fake@1", value: "fake", autoload: true })
    await startFlow(platform, definition, { deposit: 7, template: "contract" }, "evt-fail")
    await drainUntilIdle(platform, registry)
    const [flow] = await db.all("SELECT status, data FROM provider_flows WHERE id = ?", [
      "rental.confirm@1:evt-fail",
    ])
    expect(flow?.status).toBe("failed")
    expect(calls.charge).toBe(1)
    expect(calls.render).toBe(5)
    expect(calls.refund).toBe(1)
    const data = JSON.parse(String(flow?.data))
    expect(data.results[0]).toEqual({ chargeId: "ch-7" })
    expect(data.compensations[0]).toEqual({ refunded: true })
  })

  it("marks the flow needs_attention when a compensation also fails", async () => {
    db = await open()
    await migrate(db.database)
    const { platform } = testPlatform(db)
    const calls = { charge: 0, render: 0, send: 0, refund: 0 }
    const registry = setup(platform, calls, { render: true, refund: true })
    await db.database.client
      .insert(options)
      .values({ key: "provider:fake@1", value: "fake", autoload: true })
    await startFlow(platform, definition, { deposit: 3, template: "contract" }, "evt-broken")
    await drainUntilIdle(platform, registry)
    const [flow] = await db.all("SELECT status FROM provider_flows WHERE id = ?", [
      "rental.confirm@1:evt-broken",
    ])
    expect(flow?.status).toBe("needs_attention")
    expect(calls.refund).toBe(5)
    const refundJob = await db.all(
      "SELECT status, attempts, last_error FROM jobs WHERE idempotency_key = ?",
      ["rental.confirm@1:evt-broken:c0"],
    )
    expect(refundJob[0]).toMatchObject({ status: "failed", attempts: 5 })
  })
})
