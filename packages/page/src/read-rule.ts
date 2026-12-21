// The read rule of page/1. It is a file of its own, because the entry `/start` applies it before the runtime loads.

/** The facts of one procedure that the read rule needs. */
export interface ProcedureFacts {
  /** The effect of the procedure. Only `read` is open to a page action of page/1. */
  readonly effect: "read" | "write";
  /** True when the procedure has the flag for page actions. */
  readonly page: boolean;
}

/** The procedures of a host: the facts of a procedure by its name, or `undefined` for an unknown name. */
export type ProcedureLookup = (name: string) => ProcedureFacts | undefined;

/**
 * The read rule of page/1. It gives the words of the refusal, or `undefined` when the call can start. The rule fails
 * closed: an unknown procedure, a write, a procedure with no page flag and each other effect give a refusal.
 */
export function callRefusal(name: string | undefined, procedures: ProcedureLookup): string | undefined {
  if (name === undefined) return "the call names no procedure";
  const facts = procedures(name);
  if (facts === undefined) return `the host has no procedure ${name}`;
  if (facts.effect !== "read") return `${name} is not a read procedure: an action of page/1 starts only a read procedure`;
  if (!facts.page) return `${name} has no flag for page actions`;
  return undefined;
}
