/** Workers AI binding exposed by the platform so core never reads globals. */
export interface AiRunner {
  run(model: string, input: Record<string, unknown>): Promise<unknown>
}
