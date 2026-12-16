import { emailContract } from "./email.ts"
import type { ContractApi, ContractDefinition } from "./types.ts"

export * from "./conformance.ts"
export * from "./email.ts"
export * from "./types.ts"

/** Core contracts known to the registry, one entry per major version. */
export const CORE_CONTRACTS: readonly ContractDefinition[] = [emailContract]

/** `ctx.providers`: one namespace per contract id, typed from its operations. */
export interface Providers {
  email: ContractApi<typeof emailContract>
}
