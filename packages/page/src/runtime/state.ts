// The state of a page in the node store of render. Each state field is a node, and each binding has a node of the state
// that it reads. A write of a field changes the node of each binding that reads it, and the store gives that change in
// the same epoch. Then the runtime reads the binding again. An action of the page is a run of `runAction`: a set writes
// a field, and a call runs a read procedure of the host and writes its output to the field `into`. The page keeps no
// other reactive map.

import type { Json } from "@mark1russell7/coeval";
import type { ErrorRecord } from "@mark1russell7/otel-ts/error";
import { ATTR_ERROR_TYPE } from "@mark1russell7/otel-ts/semconv";
import { err, ok, type Result } from "@mark1russell7/optional";
import type { Fields } from "@mark1russell7/optional/read";
import { schemaChecker } from "@mark1russell7/optional/schema";
import { lit, record, ref, type Expr } from "@mark1russell7/render-dsl";
import { addNode, batch, plainStore, readValue, setValue, type EpochStats, type Node, type NodeId, type NodeStore } from "@mark1russell7/render-node/plain";
import { bindErrorText, bindLive, bindOnce, type Binding, type BindError, type BindOptions, type Bound, type SourceAdapter, type SourceAdapters, type StepRunner } from "@mark1russell7/splay/bind";
import type { Shape } from "@mark1russell7/splay/shapes";
import { context, SpanStatusCode, trace, type Attributes, type Context, type Span } from "@opentelemetry/api";
import { readValue as readPageValue } from "../check.ts";
import type { PageProblem, PageValue } from "../format.ts";
import { actionsOn, callRefusal, runAction, type ProcedureLookup } from "../host.ts";
import { initialState, readLinkState, type CallMark } from "../plan.ts";
import { problemText } from "../problem.ts";
import {
  ACTION_SPAN, ATTR_ACTION_COMMAND, ATTR_ACTION_ID, ATTR_ACTION_PROCEDURE, ATTR_BINDING_ID, ATTR_BINDING_SOURCE, ATTR_STALE, BINDING_SPAN, reportStateProblem, stateInstruments, type StateInstruments,
} from "./action-telemetry.ts";

/** The source kind of a binding that reads a read procedure of the host. The runtime serves it with the read rule. */
export const PROCEDURE_SOURCE = "procedure";

/** The source kind of a binding that reads a state field of the page. The source name is the name of the field. */
export const STATE_SOURCE = "state";

/** This function gives the id of the node of a state field. */
export const stateNode = (field: string): NodeId => `state:${field}`;

/** This function gives the id of the node of the state that a binding reads. */
export const bindNode = (binding: string): NodeId => `bind:${binding}`;

/** This function gives the id of the node of the last result of a binding. */
export const boundNode = (binding: string): NodeId => `bound:${binding}`;

/** This function gives the id of the node of the call mark of a block. */
export const callNode = (block: string): NodeId => `call:${block}`;

/** A call of a read procedure: the name, the input, the action that started it and a signal for a call that is old. */
export interface CallRequest {
  readonly procedure: string;
  readonly input: Json;
  /** The id of the action, or `binding:<key>` for the read of a binding. */
  readonly from: string;
  /**
   * The runtime aborts the signal when a newer write of the same target starts, or at `stop`. The target of a call is
   * its field `into`, else its action. The target of a read is its binding.
   */
  readonly signal: AbortSignal;
}

/**
 * The caller of the host, for example a procedure client. The span of the run is the active span, so the caller can
 * send the trace. The runtime applies the read rule before each call.
 */
export type PageCaller = (request: CallRequest) => unknown;

/** The kind of a problem of the page state. It is the value of `error.type`. */
export type StateProblemKind = "refused" | "invalid" | "call" | "output" | "binding";

/** A problem of the page state, with its error record. */
export interface StateProblem {
  readonly kind: StateProblemKind;
  /** The id of the action, for a problem of an action. */
  readonly action?: string;
  /** The key of the binding, for a problem of a binding. */
  readonly binding?: string;
  /** The problem in words. */
  readonly words: string;
  /** The problems with their JSON Pointers, for a run that `runAction` stopped. */
  readonly problems?: readonly PageProblem[];
  readonly record: ErrorRecord;
}

/** The end of the run of one action. */
export type ActionOutcome =
  | { readonly kind: "set"; readonly action: string; readonly field: string }
  | { readonly kind: "call"; readonly action: string; readonly procedure: string; readonly into?: string }
  | { readonly kind: "stale"; readonly action: string }
  | { readonly kind: "problem"; readonly action: string; readonly problem: StateProblem };

/** The parts of a store that a write changed. The host plans the blocks again from them. */
export interface StateChange {
  readonly state: readonly string[];
  readonly bound: readonly string[];
  readonly calls: readonly string[];
}

/** The options of a page state. */
export interface PageStateOptions {
  /** The procedures of the host, for the read rule. */
  readonly procedures: ProcedureLookup;
  /** The caller of the host. */
  readonly call: PageCaller;
  /** The adapters of the other source kinds. The runtime serves `procedure` and `state`: an adapter of the host does not replace them. */
  readonly adapters?: SourceAdapters;
  /**
   * True: the state follows each source whose adapter has `subscribe`, and each output of the source is a new result of
   * the binding. A change of a field that the binding reads starts the follow again, with the new values. The default is
   * false: the state reads each source one time.
   */
  readonly follow?: boolean;
  /**
   * The step runner of the host, for a binding with steps. Its state has each declared state field: a field with no value
   * is `null`. So a step can tell "no value" from a name that the page does not have.
   */
  readonly runStep?: StepRunner;
  /** The shapes of the bindings. The default is the shapes of splay. */
  readonly shapes?: readonly Shape[];
  /** The state values of the address of the page. Only a field with `keep: "link"` and a value that fits takes one. */
  readonly link?: Readonly<Record<string, unknown>>;
  /** This function gets each change of the store, after the epoch. */
  readonly onChange?: (change: StateChange) => void;
  /** This function gets each problem, with its error record. The runtime writes nothing on the console. */
  readonly onProblem?: (problem: StateProblem) => void;
}

/**
 * The read-only view of the node store of a page. The host reads the nodes. Only the page state writes them, so each
 * write gets its schema check and the reads of its bindings.
 */
export interface PageStore {
  readonly nodes: ReadonlyMap<NodeId, Node>;
  /** The record of the last epoch, or `null` before the first epoch. */
  readonly epochStats: EpochStats | null;
}

/** The state of one page. */
export interface PageState {
  /** The node store of the page, read-only. Each state field, binding and call mark is a node. */
  readonly store: PageStore;
  /** This function gives the values of the state fields that have a value. */
  values(): Record<string, Json>;
  /** This function gives the facts of a draw plan: the state, the result of each binding and the mark of each call. */
  facts(): { state: Record<string, Json>; bound: Record<string, Result<Bound, BindError>>; calls: Record<string, CallMark> };
  /** This function writes a state field, for example from the address. The value must fit the schema of the field. */
  set(field: string, value: unknown): Result<void, string>;
  /**
   * This function makes the writes of `fn` one epoch, for example two `set` calls. Then it reads each binding whose
   * state changed. A write inside an outer batch of the store throws, because the bindings do not read the change.
   */
  batch(fn: () => void): void;
  /**
   * This function runs the actions that an event of a block starts, in the order of the page, one after the other. Each
   * run is in the context `from`. The default is the active context.
   */
  dispatch(block: string, event: string, payload?: unknown, from?: Context): Promise<ActionOutcome[]>;
  /** This function gives a promise that ends when no read of a binding runs. */
  settled(): Promise<void>;
  /** This function stops each call and each read. A result that comes later changes nothing. */
  stop(): void;
}

const isJsonValue = (value: unknown, depth = 0): boolean => {
  if (depth > 64) return false;
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((item) => isJsonValue(item, depth + 1));
  if (typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return false;
  return Object.values(value).every((item) => isJsonValue(item, depth + 1));
};

const fieldsOfArgs = (args: unknown, out: Set<string>): void => {
  if (Array.isArray(args)) {
    for (const item of args) fieldsOfArgs(item, out);
    return;
  }
  if (args === null || typeof args !== "object") return;
  for (const [key, item] of Object.entries(args)) {
    if (key === "$state" && typeof item === "string") out.add(item);
    else fieldsOfArgs(item, out);
  }
};

/**
 * This function gives the state fields that the read of a binding uses: the `{ $state }` arguments and the field of a
 * `state` source. A binding with steps uses each field, because a step program can read the full state.
 */
export function bindingReads(binding: Binding, fields: readonly string[]): string[] {
  if (binding.steps !== undefined && binding.steps.length > 0) return [...fields];
  const out = new Set<string>();
  fieldsOfArgs(binding.source.args, out);
  if (binding.source.kind === STATE_SOURCE) out.add(binding.source.name);
  return fields.filter((f) => out.has(f));
}

const some = (store: NodeStore, id: NodeId): { readonly value: unknown } | undefined => {
  const got = readValue(store, id);
  return got.tag === "some" ? { value: got.value } : undefined;
};

const asError = (cause: unknown): Error => (cause instanceof Error ? cause : new Error(String(cause)));

/** This function gives the text of a bind error, with the message of the error of a read that threw. */
const bindText = (error: BindError): string => (error.stage === "source" && error.cause instanceof Error ? `${bindErrorText(error)} (${error.cause.message})` : bindErrorText(error));

/** This function gives the parts of a store that the nodes of an epoch changed. */
const changeOf = (changed: ReadonlySet<NodeId>): StateChange => {
  const pick = (prefix: string): string[] => [...changed].filter((id) => id.startsWith(prefix)).map((id) => id.slice(prefix.length));
  return { state: pick("state:"), bound: pick("bound:"), calls: pick("call:") };
};

/** This function gives the attribute of a read that failed. */
const readFailure = (result: Result<Bound, BindError>): Attributes => (result.tag === "err" ? { [ATTR_ERROR_TYPE]: "binding" } : {});

const seconds = (start: number): number => (performance.now() - start) / 1000;

/**
 * This function makes the state of a page. Each state field gets a node with its initial value or its value from the
 * address. Each binding gets a node. It starts the first read of each binding. A page that fails the form check
 * gives its problems, so no action of a bad page runs.
 */
export function pageState(page: unknown, options: PageStateOptions): Result<PageState, readonly PageProblem[]> {
  const read = readPageValue(page, options.shapes === undefined ? {} : { shapes: options.shapes });
  return read.tag === "err" ? read : ok(checkedState(read.value, options));
}

/** This function makes the state of a page that passed the form check. `mountPage` uses it, so a load checks its page one time. */
export function checkedState(value: PageValue, options: PageStateOptions): PageState {
  const shapes = options.shapes === undefined ? {} : { shapes: options.shapes };
  const fields = Object.keys(value.state);
  const instruments: StateInstruments = stateInstruments();
  // page/1 evaluates no formula, so the store has no evaluator.
  const store = plainStore();
  const latest = new Map<string, { readonly seq: number; readonly controller: AbortController }>();
  /** The last read of each binding. A read that a newer read replaced is not in the map, so `settled` does not wait for it. */
  const reading = new Map<string, Promise<void>>();
  /** The call that owns the mark of each block: the last call that the block started. */
  const marks = new Map<string, number>();
  const hostStep = options.runStep;
  /** The step runner with each declared state field. An argument `{ $state }` still needs a value, so only a step gets the nulls. */
  const runStep: StepRunner | undefined =
    hostStep === undefined ? undefined : (step, rows, from) => hostStep(step, rows, { ...from, state: Object.fromEntries(fields.map((field) => [field, Object.hasOwn(from.state, field) ? from.state[field] : null])) });
  let seq = 0;
  let stopped = false;
  /** The depth of the writes in progress. A write inside a write joins the epoch of the outer write. */
  let depth = 0;
  let wrote = false;

  const put = (id: NodeId, data: unknown): void => {
    wrote = true;
    // The expression of a node is the source of truth. A copy keeps a change in place of the caller out of the state.
    const own = id.startsWith("state:") ? structuredClone(data) : data;
    if (store.nodes.has(id)) setValue(store, id, own);
    else addNode(store, lit(own), id);
  };

  const problem = (kind: StateProblemKind, error: Error, from: Context, about: { readonly action?: string; readonly binding?: string; readonly problems?: readonly PageProblem[] }, detail: Readonly<Record<string, string>>): StateProblem => {
    const extra = about.binding === undefined ? {} : { [ATTR_BINDING_SOURCE]: value.bindings[about.binding]?.source.kind ?? "" };
    const found = reportStateProblem(instruments, kind, error, from, extra, detail);
    const out: StateProblem = { kind, words: error.message, record: found, ...about };
    options.onProblem?.(out);
    return out;
  };

  /**
   * A new token for the key: the older call or read of the key gets the abort. The key of a call is `into:<field>` when
   * the call writes a field, else `action:<id>`. A set claims `into:<field>`, so it drops a pending call into its field.
   */
  const claim = (key: string): { readonly seq: number; readonly signal: AbortSignal } => {
    latest.get(key)?.controller.abort();
    const controller = new AbortController();
    seq += 1;
    latest.set(key, { seq, controller });
    return { seq, signal: controller.signal };
  };
  const isLatest = (key: string, token: number): boolean => !stopped && latest.get(key)?.seq === token;

  const startRead = (key: string): void => {
    const binding = value.bindings[key] as Binding;
    const inputs = (some(store, bindNode(key))?.value ?? {}) as Fields;
    const token = claim(`binding:${key}`);
    const span: Span = instruments.tracer.startSpan(BINDING_SPAN, { attributes: { [ATTR_BINDING_ID]: key, [ATTR_BINDING_SOURCE]: binding.source.kind } }, context.active());
    const ctx = trace.setSpan(context.active(), span);
    const procedure: SourceAdapter = {
      read: (request) => {
        const refusal = callRefusal(request.name, options.procedures);
        if (refusal !== undefined) throw new Error(refusal);
        return options.call({ procedure: request.name, input: request.args as Json, from: `binding:${key}`, signal: token.signal });
      },
    };
    const stateSource: SourceAdapter = {
      read: (request) => {
        if (!Object.hasOwn(inputs, request.name)) throw new Error(`the state field ${request.name} has no value`);
        return inputs[request.name];
      },
    };
    const adapters: SourceAdapters = { ...options.adapters, [PROCEDURE_SOURCE]: procedure, [STATE_SOURCE]: stateSource };
    const bindOptions: BindOptions = { state: inputs, ...shapes, ...(runStep === undefined ? {} : { runStep }) };
    const start = performance.now();
    const timed = (extra: Attributes): void => instruments.bindingDuration.record(seconds(start), { [ATTR_BINDING_SOURCE]: binding.source.kind, ...extra }, ctx);
    const old = (): void => {
      span.setAttribute(ATTR_STALE, true);
      timed({ [ATTR_STALE]: true });
    };
    const land = (result: Result<Bound, BindError>): void => {
      if (result.tag === "err") problem("binding", new Error(`the binding ${key} gave no data: ${bindText(result.error)}`), ctx, { binding: key }, { [ATTR_BINDING_ID]: key });
      write(() => put(boundNode(key), result));
    };

    const readOnce = async (): Promise<void> => {
      const result = await bindOnce(binding, adapters, bindOptions);
      if (!isLatest(`binding:${key}`, token.seq)) {
        old();
        return;
      }
      timed(readFailure(result));
      land(result);
    };

    /** The follow of a source. Its span and its duration end with the first result, or with the abort before it. */
    const follow = (): Promise<void> =>
      new Promise((done) => {
        let first = true;
        const stop = bindLive(binding, adapters, bindOptions, (result) => {
          if (!isLatest(`binding:${key}`, token.seq)) return;
          if (first) timed(readFailure(result));
          first = false;
          try {
            context.with(ctx, () => land(result));
          } finally {
            done();
          }
        });
        const end = (): void => {
          stop();
          if (first) old();
          first = false;
          done();
        };
        // The first output can come before `bindLive` gives its stop, and a change of the host can then abort the follow.
        if (token.signal.aborted) end();
        else token.signal.addEventListener("abort", end, { once: true });
      });

    const follows = options.follow === true && adapters[binding.source.kind]?.subscribe !== undefined;
    const run = context.with(ctx, follows ? follow : readOnce).finally(() => span.end());
    const tracked = run.then(() => undefined, () => undefined);
    reading.set(key, tracked);
    void tracked.finally(() => {
      if (reading.get(key) === tracked) reading.delete(key);
    });
  };

  /**
   * This function makes `fn` one epoch. Then it reads each binding whose state changed, and it tells the host. A write
   * inside a write joins the outer epoch. A write inside an outer batch of the store throws, because the bindings do not read the change.
   */
  const write = (fn: () => void): void => {
    if (stopped) return;
    if (depth > 0) {
      fn();
      return;
    }
    const before = store.epochStats;
    wrote = false;
    depth += 1;
    try {
      batch(store, fn);
    } finally {
      depth -= 1;
    }
    // Each batch at the top ends with an epoch, and the epoch makes a new record. No new record means an outer batch.
    if (store.epochStats === before) {
      if (wrote) throw new Error("a write of the page state inside an outer batch of the store: the bindings do not read the change");
      return;
    }
    const changed = store.epochStats?.changed ?? new Set<NodeId>();
    const change = changeOf(changed);
    for (const id of changed) if (id.startsWith("bind:")) startRead(id.slice("bind:".length));
    if (change.state.length + change.bound.length + change.calls.length > 0) options.onChange?.(change);
  };

  const values = (): Record<string, Json> => {
    const out: Record<string, Json> = {};
    for (const field of fields) {
      const got = some(store, stateNode(field));
      if (got !== undefined) out[field] = got.value as Json;
    }
    return out;
  };

  const facts: PageState["facts"] = () => {
    const bound: Record<string, Result<Bound, BindError>> = {};
    for (const key of Object.keys(value.bindings)) {
      const got = some(store, boundNode(key));
      if (got !== undefined) bound[key] = got.value as Result<Bound, BindError>;
    }
    const calls: Record<string, CallMark> = {};
    for (const key of Object.keys(value.blocks)) {
      const got = some(store, callNode(key));
      if (got?.value !== undefined) calls[key] = got.value as CallMark;
    }
    return { state: values(), bound, calls };
  };

  const fits = (field: string, data: unknown): string | undefined => {
    const schema = value.state[field]?.schema;
    if (schema === undefined) return `the page has no state field ${field}`;
    if (!isJsonValue(data)) return `the value for the state field ${field} is not JSON`;
    const checker = schemaChecker(schema);
    if (checker.tag === "err") return `the schema of the state field ${field} is bad`;
    return checker.value(data).tag === "ok" ? undefined : `the value does not fit the state field ${field}`;
  };

  /** This function writes the call mark of a block, only for the call that owns the mark. */
  const mark = (block: string, token: number, data: CallMark | undefined): void => {
    if (marks.get(block) !== token) return;
    if (data === undefined) marks.delete(block);
    write(() => put(callNode(block), data));
  };

  const runOne = async (id: string, payload: unknown, from: Context): Promise<ActionOutcome> => {
    const span = instruments.tracer.startSpan(ACTION_SPAN, { attributes: { [ATTR_ACTION_ID]: id } }, from);
    const ctx = trace.setSpan(from, span);
    const start = performance.now();
    const action = value.actions.find((a) => a.id === id);
    let command = action !== undefined && "call" in action.command ? "call" : "set";
    let ended = false;
    const end = (kind?: string, stale = false): void => {
      if (ended) return;
      ended = true;
      instruments.actionDuration.record(seconds(start), { [ATTR_ACTION_COMMAND]: command, ...(kind === undefined ? {} : { [ATTR_ERROR_TYPE]: kind }), ...(stale ? { [ATTR_STALE]: true } : {}) }, ctx);
      if (stale) span.setAttribute(ATTR_STALE, true);
      span.end();
    };
    span.setAttribute(ATTR_ACTION_COMMAND, command);
    try {
      if (payload !== undefined && !isJsonValue(payload)) {
        const found = problem("invalid", new Error(`the payload of the event of the action ${id} is not JSON`), ctx, { action: id }, { [ATTR_ACTION_ID]: id });
        end("invalid");
        return { kind: "problem", action: id, problem: found };
      }
      const run = runAction(value, id, { event: payload as Json, state: values() }, options.procedures, shapes);
      if (run.tag === "err") {
        const refused = run.error.some((p) => p.pointer.endsWith("/command/call/type"));
        const kind: StateProblemKind = refused ? "refused" : "invalid";
        const found = problem(kind, new Error(run.error.map(problemText).join("; ")), ctx, { action: id, problems: run.error }, { [ATTR_ACTION_ID]: id });
        end(kind);
        return { kind: "problem", action: id, problem: found };
      }
      if (run.value.kind === "set") {
        command = "set";
        const { field, value: data } = run.value;
        // The set claims its field, so a call into the field that is pending gives no output.
        claim(`into:${field}`);
        context.with(ctx, () => write(() => put(stateNode(field), data)));
        end();
        return { kind: "set", action: id, field };
      }
      command = "call";
      const { procedure, input, into } = run.value;
      span.setAttribute(ATTR_ACTION_PROCEDURE, procedure);
      const block = (action as { readonly on: { readonly block: string } }).on.block;
      const key = into === undefined ? `action:${id}` : `into:${into}`;
      const token = claim(key);
      marks.set(block, token.seq);
      context.with(ctx, () => write(() => put(callNode(block), { busy: true })));
      const stale = (): ActionOutcome => {
        context.with(ctx, () => mark(block, token.seq, undefined));
        end(undefined, true);
        return { kind: "stale", action: id };
      };
      let output: unknown;
      try {
        output = await context.with(ctx, () => options.call({ procedure, input, from: id, signal: token.signal }));
      } catch (cause) {
        if (!isLatest(key, token.seq)) return stale();
        const found = problem("call", asError(cause), ctx, { action: id }, { [ATTR_ACTION_ID]: id, [ATTR_ACTION_PROCEDURE]: procedure });
        // The mark is on the page, so its words come from the error record, after the redaction of secrets.
        context.with(ctx, () => mark(block, token.seq, { failed: found.record.message }));
        end("call");
        return { kind: "problem", action: id, problem: found };
      }
      if (!isLatest(key, token.seq)) return stale();
      const misfit = into === undefined ? undefined : fits(into, output);
      if (misfit !== undefined) {
        const found = problem("output", new Error(`the output of ${procedure}: ${misfit}`), ctx, { action: id }, { [ATTR_ACTION_ID]: id, [ATTR_ACTION_PROCEDURE]: procedure });
        context.with(ctx, () => mark(block, token.seq, { failed: found.record.message }));
        end("output");
        return { kind: "problem", action: id, problem: found };
      }
      context.with(ctx, () =>
        write(() => {
          if (into !== undefined) put(stateNode(into), output);
          mark(block, token.seq, undefined);
        }),
      );
      end();
      return { kind: "call", action: id, procedure, ...(into === undefined ? {} : { into }) };
    } catch (cause) {
      // A callback of the host threw, or a write was inside an outer batch. The span still ends, with its duration.
      const error = asError(cause);
      span.recordException(error);
      span.setStatus({ code: SpanStatusCode.ERROR, message: error.message });
      end(error.name);
      throw cause;
    } finally {
      end();
    }
  };

  // The nodes of the state fields come first, so the node of each binding finds its reads.
  const start = { ...initialState(value), ...readLinkState(value, options.link ?? {}) };
  write(() => {
    for (const [field, data] of Object.entries(start)) put(stateNode(field), data);
    for (const [key, binding] of Object.entries(value.bindings)) {
      const reads: Record<string, Expr> = {};
      for (const field of bindingReads(binding, fields)) reads[field] = ref(stateNode(field));
      addNode(store, record(reads), bindNode(key));
    }
  });

  return {
    store,
    values,
    facts,
    set: (field, data) => {
      const misfit = fits(field, data);
      if (misfit !== undefined) return err(misfit);
      // The newest write of a field wins: a call into the field that is pending gives no output.
      claim(`into:${field}`);
      write(() => put(stateNode(field), data));
      return ok(undefined);
    },
    batch: (fn) => write(fn),
    dispatch: async (block, event, payload, from = context.active()) => {
      const out: ActionOutcome[] = [];
      for (const id of actionsOn(value, block, event)) {
        if (stopped) break;
        out.push(await runOne(id, payload, from));
      }
      return out;
    },
    settled: async () => {
      while (reading.size > 0) await Promise.all(reading.values());
    },
    stop: () => {
      stopped = true;
      for (const { controller } of latest.values()) controller.abort();
      // A read after stop changes nothing, so `settled` does not wait for it.
      reading.clear();
    },
  };
}
