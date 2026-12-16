import type { ContractDefinition } from "./types.ts"

export interface ConformanceCase {
  name: string
  operation: string
  input: unknown
}

export interface ConformanceFailure {
  case: string
  message: string
}

export interface ConformanceResult {
  ok: boolean
  failures: ConformanceFailure[]
}

type OperationImpl = (input: unknown) => Promise<unknown>
export type ConformanceImpl = Record<string, OperationImpl>

const EMAIL_CASES: readonly ConformanceCase[] = [
  {
    name: "valid message returns {id}",
    operation: "send",
    input: { to: "a@example.com", subject: "Hello", text: "Body" },
  },
  {
    name: "multiple recipients",
    operation: "send",
    input: {
      to: ["a@example.com", { email: "b@example.com", name: "Bee" }],
      subject: "Hello",
      text: "Body",
    },
  },
  {
    name: "html-only message",
    operation: "send",
    input: { to: "a@example.com", subject: "Hello", html: "<p>Body</p>" },
  },
]

/** Cases every provider of the contract must pass before it is activated (provider.md §2). */
export function conformanceCases(contract: ContractDefinition): readonly ConformanceCase[] {
  if (contract.id === "email" && contract.version === 1) return EMAIL_CASES
  return []
}

/** Runs the contract's conformance cases against one provider implementation. */
export async function runConformance(
  contract: ContractDefinition,
  impl: ConformanceImpl,
): Promise<ConformanceResult> {
  const failures: ConformanceFailure[] = []
  for (const testCase of conformanceCases(contract)) {
    const operation = contract.operations[testCase.operation]
    if (!operation) {
      failures.push({ case: testCase.name, message: `Unknown operation: ${testCase.operation}` })
      continue
    }
    const parsedInput = operation.input.safeParse(testCase.input)
    if (!parsedInput.success) {
      failures.push({ case: testCase.name, message: "Invalid conformance input" })
      continue
    }
    const call = impl[testCase.operation]
    if (typeof call !== "function") {
      failures.push({ case: testCase.name, message: `Missing operation: ${testCase.operation}` })
      continue
    }
    try {
      const output = await call(parsedInput.data)
      const parsedOutput = operation.output.safeParse(output)
      if (!parsedOutput.success) {
        failures.push({
          case: testCase.name,
          message: `Invalid output for ${contract.id}.${testCase.operation}`,
        })
      }
    } catch (error) {
      failures.push({
        case: testCase.name,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return { ok: failures.length === 0, failures }
}
