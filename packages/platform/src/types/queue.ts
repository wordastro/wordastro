export interface QueueJob<T = unknown> {
  id: string
  type: string
  payload: T
  attempts: number
  createdAt: string
}

export interface QueueSendOptions<T = unknown> {
  type: string
  payload?: T
  /** The same key does not enqueue a second job. */
  idempotencyKey?: string
  runAt?: Date
}

export interface QueueSendResult {
  id: string
  duplicate: boolean
}

export type QueueHandler = (job: QueueJob) => Promise<void> | void

export interface Queue {
  send<T>(options: QueueSendOptions<T>): Promise<QueueSendResult>
  /** Registers a consumer; the returned function unregisters it. */
  consume(handler: QueueHandler): () => void
}
