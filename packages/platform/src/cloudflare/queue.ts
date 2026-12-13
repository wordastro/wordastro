import type {
  QueueHandler,
  QueueJob,
  QueueSendOptions,
  QueueSendResult,
  Queue as WaQueue,
} from "../types/queue.ts"

interface JobEnvelope {
  id: string
  type: string
  payload: unknown
  attempts: number
  createdAt: string
}

export interface CloudflareQueue extends WaQueue {
  /** For the Worker `queue()` handler: fans the incoming batch out to local consumers. */
  dispatch(messages: JobEnvelope[]): Promise<void>
}

export interface CloudflareQueueOptions {
  binding?: Queue<unknown>
}

export function createCloudflareQueue(options: CloudflareQueueOptions = {}): CloudflareQueue {
  const handlers = new Set<QueueHandler>()
  const seenKeys = new Map<string, string>()

  const deliver = async (envelope: JobEnvelope): Promise<void> => {
    const job: QueueJob = { ...envelope }
    for (const handler of handlers) await handler(job)
  }

  return {
    async send<T>(send: QueueSendOptions<T>): Promise<QueueSendResult> {
      if (send.idempotencyKey) {
        const existing = seenKeys.get(send.idempotencyKey)
        if (existing) return { id: existing, duplicate: true }
      }
      const envelope: JobEnvelope = {
        id: crypto.randomUUID(),
        type: send.type,
        payload: send.payload ?? null,
        attempts: 0,
        createdAt: new Date().toISOString(),
      }
      if (send.idempotencyKey) seenKeys.set(send.idempotencyKey, envelope.id)
      if (options.binding) await options.binding.send(envelope)
      if (handlers.size > 0) await deliver(envelope)
      return { id: envelope.id, duplicate: false }
    },

    consume(handler: QueueHandler): () => void {
      handlers.add(handler)
      return () => handlers.delete(handler)
    },

    async dispatch(messages: JobEnvelope[]): Promise<void> {
      for (const message of messages) await deliver(message)
    },
  }
}
