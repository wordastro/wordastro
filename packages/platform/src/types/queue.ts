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
  /** Aynı anahtar ikinci kez iş üretmez. */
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
  /** Tüketici kaydı; dönen fonksiyon kaydı kaldırır. */
  consume(handler: QueueHandler): () => void
}
