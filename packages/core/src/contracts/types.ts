import type { z } from "zod"

/** Contracts and provider types (docs/10-eklenti-sistemi/provider.md §2-§7, §17). */
export type ContractMode = "exclusive" | "fanout"
export type ContractFailMode = "open" | "closed"

export interface OperationDefinition {
  input: z.ZodType
  output: z.ZodType
}

export interface ContractDefinition<
  Id extends string = string,
  Version extends number = number,
  Operations extends Record<string, OperationDefinition> = Record<string, OperationDefinition>,
> {
  readonly id: Id
  readonly version: Version
  readonly mode: ContractMode
  readonly failMode: ContractFailMode
  readonly operations: Operations
}

export function defineContract<
  const Id extends string,
  const Version extends number,
  const Operations extends Record<string, OperationDefinition>,
>(
  definition: ContractDefinition<Id, Version, Operations>,
): ContractDefinition<Id, Version, Operations> {
  return definition
}

export type ContractRef = `${string}@${number}`

export type OperationCall<Operation extends OperationDefinition> = (
  input: z.input<Operation["input"]>,
) => Promise<z.output<Operation["output"]>>

export type ContractApi<Contract extends ContractDefinition> = {
  [Key in keyof Contract["operations"]]: OperationCall<Contract["operations"][Key]>
}

export type ProviderErrorCode =
  | "PROVIDER_UNAVAILABLE"
  | "PROVIDER_TIMEOUT"
  | "PROVIDER_BAD_RESPONSE"
  | "PROVIDER_CALL_LIMIT"
  | "CONTRACT_VERSION_UNSUPPORTED"
  | "CONTRACT_CONFORMANCE_FAILED"
  | "DEFINITION_STEP_LIMIT"
  | "PROVIDER_SIGNATURE_INVALID"
  | "PROVIDER_HOLD_CONFLICT"
  | "PROVIDER_QUOTA_EXCEEDED"
  | "CHANGESET_NOT_PENDING"

export class ProviderError extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options)
    this.name = "ProviderError"
  }
}
