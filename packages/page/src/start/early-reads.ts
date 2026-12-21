// The early reads of a page: the first read of each binding starts before the runtime is there. The page is data, so
// its first reads are known when the page is known. The runtime then takes each answer in place of a call of its own.
//
// An early read is only a guess about the call of the runtime. The runtime makes the call: its check, its state and its
// read rule decide. It takes an answer only when the procedure and the input are the same. Thus a wrong guess costs one
// call of a read procedure, and it never gives wrong data.

import { isRecord } from "@mark1russell7/optional/read";
import { PAGE_LIMITS } from "../format.ts";
import { callRefusal, type ProcedureLookup } from "../read-rule.ts";
import type { CallRequest, PageCaller } from "../runtime/state.ts";

/** The end of an early read: the runtime took it, or the runtime did not make that call. */
export type EarlyReadOutcome = "used" | "dropped";

/** The options of the early reads. */
export interface EarlyReadOptions {
  readonly procedures: ProcedureLookup;
  readonly call: PageCaller;
  /** The state values of the address. Only the runtime can check them, so a binding that reads one of them waits. */
  readonly link?: Readonly<Record<string, unknown>>;
  /** This function runs the call of one early read, for example in a span. */
  readonly run?: (binding: string, call: () => unknown) => unknown;
  /** This function gets the end of each early read. */
  readonly onEnd?: (outcome: EarlyReadOutcome) => void;
}

/** The early reads of one page. */
export interface EarlyReads {
  /** The caller for the runtime. It gives the answer of an early read one time. It gives each other call to the host. */
  readonly call: PageCaller;
  /** This function aborts each early read that the runtime did not take. */
  drop(): void;
}

interface Pending {
  readonly procedure: string;
  readonly input: string;
  readonly controller: AbortController;
  readonly answer: Promise<unknown>;
}

const isPlain = (value: unknown): boolean => value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean";

/** This function gives the argument with the initial value of its state field, or `undefined` when only the runtime can know it. */
function argOf(arg: unknown, state: Readonly<Record<string, unknown>>, link: Readonly<Record<string, unknown>>): { readonly value: unknown } | undefined {
  if (isPlain(arg)) return { value: arg };
  if (!isRecord(arg) || Object.keys(arg).length !== 1 || typeof arg["$state"] !== "string") return undefined;
  const name = arg["$state"];
  const field = Object.hasOwn(state, name) && !Object.hasOwn(link, name) ? state[name] : undefined;
  return isRecord(field) && isPlain(field["initial"]) ? { value: field["initial"] } : undefined;
}

/** This function gives the input of the first read of a source, or `undefined` when only the runtime can know it. */
function inputOf(args: unknown, state: Readonly<Record<string, unknown>>, link: Readonly<Record<string, unknown>>): Record<string, unknown> | undefined {
  if (args === undefined) return {};
  if (!isRecord(args)) return undefined;
  const entries: [string, unknown][] = [];
  for (const [key, arg] of Object.entries(args)) {
    const got = argOf(arg, state, link);
    if (got === undefined) return undefined;
    entries.push([key, got.value]);
  }
  return Object.fromEntries(entries);
}

/**
 * This function starts the first read of each binding of the kind `procedure`. The page did not pass its check yet, so
 * each part that does not have the correct form has no early read. The read rule applies before each call.
 */
export function earlyReads(page: unknown, options: EarlyReadOptions): EarlyReads {
  const { procedures, call, link = {}, run = (_binding: string, start: () => unknown): unknown => start(), onEnd } = options;
  const pending = new Map<string, Pending>();
  const bindings = isRecord(page) && isRecord(page["bindings"]) ? Object.entries(page["bindings"]) : [];
  const state = isRecord(page) && isRecord(page["state"]) ? page["state"] : {};
  // A page with too many bindings does not pass the check, so it starts no call here.
  for (const [key, binding] of bindings.length > PAGE_LIMITS.bindings ? [] : bindings) {
    const source = isRecord(binding) ? binding["source"] : undefined;
    if (!isRecord(source) || source["kind"] !== "procedure" || typeof source["name"] !== "string") continue;
    const procedure = source["name"];
    const input = inputOf(source["args"], state, link);
    if (input === undefined || callRefusal(procedure, procedures) !== undefined) continue;
    const controller = new AbortController();
    const from = `binding:${key}`;
    const request = { procedure, input, from, signal: controller.signal } as CallRequest;
    // The executor runs at once, and a call that throws becomes a rejection.
    const answer = new Promise((resolve) => resolve(run(key, () => call(request))));
    // The runtime reports the failure when it takes the answer. A read that nobody takes has no reader for its failure.
    answer.catch(() => undefined);
    pending.set(from, { procedure, input: JSON.stringify(input), controller, answer });
  }
  const end = (read: Pending, outcome: EarlyReadOutcome): void => {
    if (outcome === "dropped") read.controller.abort();
    onEnd?.(outcome);
  };
  return {
    call(request) {
      const read = pending.get(request.from);
      if (read === undefined) return call(request);
      pending.delete(request.from);
      if (request.signal.aborted || read.procedure !== request.procedure || read.input !== JSON.stringify(request.input)) {
        end(read, "dropped");
        return call(request);
      }
      request.signal.addEventListener("abort", () => read.controller.abort(), { once: true });
      end(read, "used");
      return read.answer;
    },
    drop() {
      for (const read of pending.values()) end(read, "dropped");
      pending.clear();
    },
  };
}
