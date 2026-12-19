// The facts of a host: its catalog of components and its procedures. The write check refuses a block whose view the
// catalog lacks, and an action whose call is not a read procedure with the flag for page actions. The run of an action
// applies the read rule again, so a page from a store that did not check it still starts no write.

import { isTypeRef, ref, typePath, type Json } from "@mark1russell7/coeval";
import { err, ok, type Result } from "@mark1russell7/optional";
import { schemaChecker } from "@mark1russell7/optional/schema";
import { resolveMajor, validate, type Catalog } from "@mark1russell7/splay/catalog";
import { SHAPES } from "@mark1russell7/splay/shapes";
import { plainData, resolveArg, storedPointer, type ArgValues } from "./args.ts";
import { pageProblems, readValue, type ReadOptions } from "./check.ts";
import type { CallCommand, PageProblem, PageValue, SetCommand, StoredPage } from "./format.ts";
import { problem, under } from "./problem.ts";

/** The facts of one procedure that the read rule needs. */
export interface ProcedureFacts {
  /** The effect of the procedure. Only `read` is open to a page action of page/1. */
  readonly effect: "read" | "write";
  /** True when the procedure has the flag for page actions. */
  readonly page: boolean;
}

/** The procedures of a host: the facts of a procedure by its name, or `undefined` for an unknown name. */
export type ProcedureLookup = (name: string) => ProcedureFacts | undefined;

/** The facts of a host for the write check. */
export interface HostFacts extends ReadOptions {
  /** The catalog of components of the host. */
  readonly catalog: Catalog;
  /** The procedures of the host. */
  readonly procedures: ProcedureLookup;
}

/** This function gives the name of the procedure of a call: the steps of its type, joined with a dot. */
export function procedureName(type: unknown): string | undefined {
  if (!isTypeRef(type) || type === "ref" || type === "lit") return undefined;
  const steps = typePath(type);
  if (steps === undefined || steps.length === 0 || !steps.every((s) => typeof s === "string" && s !== "")) return undefined;
  return steps.join(".");
}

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

/**
 * This function gives the problems of a page against the facts of a host. The pointers start at the value of the page.
 * Use it after the form check (`valueProblems`).
 */
export function hostProblems(value: PageValue, host: HostFacts): PageProblem[] {
  const out: PageProblem[] = [];
  const events = new Map<string, ReadonlySet<string>>();
  for (const [key, block] of Object.entries(value.blocks)) {
    const at = ["blocks", key];
    const resolved = resolveMajor(host.catalog, block.major === undefined ? block.view : `${block.view}@${block.major}`, plainData(block.props ?? {}));
    if (resolved.tag === "err") {
      for (const p of resolved.error) out.push(problem([...at, "view"], p.words));
      continue;
    }
    const { record } = resolved.value;
    events.set(key, new Set(record.actions.map((a) => a.event)));
    const checker = schemaChecker(resolved.value.schema);
    if (checker.tag === "ok") {
      const fits = checker.value(resolved.value.props);
      if (fits.tag === "err") for (const e of fits.error) out.push({ pointer: problem([...at, "props"], "").pointer + storedPointer(block.props, e.pointer), words: `the props do not fit the component ${record.id} (${e.keyword})` });
    } else {
      out.push(problem([...at, "view"], `the catalog has a bad props schema for ${record.id}`));
    }
    if (block.rows !== undefined) {
      const rows = validate(host.catalog, record.id, resolved.value.props, plainData(block.rows), host.shapes ?? SHAPES);
      for (const p of rows) if (p.pointer.startsWith("/rows")) out.push({ pointer: problem(at, "").pointer + storedPointer({ rows: block.rows }, p.pointer), words: p.words });
    }
    if (block.bind !== undefined) {
      const binding = value.bindings[block.bind];
      const accepted = record.accepts.map((a) => a.shape);
      if (binding !== undefined && !accepted.includes(binding.shape)) {
        out.push(problem([...at, "bind"], `the component ${record.id} does not accept the shape ${binding.shape}: it accepts ${accepted.join(", ") || "no shape"}`));
      }
    }
  }
  value.actions.forEach((action, i) => {
    const at = ["actions", i];
    const known = events.get(action.on.block);
    if (known !== undefined && !known.has(action.on.event)) {
      out.push(problem([...at, "on", "event"], `the block ${action.on.block} emits no event ${action.on.event}: it emits ${[...known].join(", ") || "no event"}`));
    }
    if ("call" in action.command) {
      const refusal = callRefusal(procedureName(action.command.call.type), host.procedures);
      if (refusal !== undefined) out.push(problem([...at, "command", "call", "type"], refusal));
    }
  });
  return out;
}

/** This function gives the problems of a write of a page: the form check, then the check against the host. */
export function writeProblems(data: unknown, host: HostFacts): PageProblem[] {
  const form = pageProblems(data, host);
  if (form.length > 0) return form;
  return under(["value"], hostProblems((data as StoredPage).value, host));
}

/** This function reads a page for a write, or gives its problems. */
export function checkWrite(data: unknown, host: HostFacts): Result<StoredPage, readonly PageProblem[]> {
  const problems = writeProblems(data, host);
  return problems.length === 0 ? ok(data as StoredPage) : err(problems);
}

/** The run of an action: a call of a read procedure, or a write of a state field. The host starts it as the caller. */
export type ActionRun =
  | { readonly kind: "call"; readonly action: string; readonly procedure: string; readonly input: Json; readonly into?: string }
  | { readonly kind: "set"; readonly action: string; readonly field: string; readonly value: Json };

/** This function gives the ids of the actions that an event of a block starts, in the order of the page. */
export function actionsOn(value: PageValue, block: string, event: string): string[] {
  return value.actions.filter((a) => a.on.block === block && a.on.event === event).map((a) => a.id);
}

/**
 * This function gives the run of one action, or the problems that stop it. It checks the form of the page again and
 * applies the read rule. Then it resolves the references of the arguments, and it checks the value of a set against the
 * schema of its state field. Each problem stops the run: the rule fails closed.
 */
export function runAction(value: unknown, id: string, values: ArgValues, procedures: ProcedureLookup, options: ReadOptions = {}): Result<ActionRun, readonly PageProblem[]> {
  const read = readValue(value, options);
  if (read.tag === "err") return read;
  const page = read.value;
  const index = page.actions.findIndex((a) => a.id === id);
  const action = page.actions[index];
  if (action === undefined) return err([problem(["actions"], `the page has no action ${id}`)]);
  const at = ["actions", index];
  if (action.disabled === true) return err([problem([...at, "disabled"], `the action ${id} is disabled`)]);
  if ("call" in action.command) {
    const command: CallCommand = action.command;
    const name = procedureName(command.call.type);
    const refusal = callRefusal(name, procedures);
    if (refusal !== undefined || name === undefined) return err([problem([...at, "command", "call", "type"], refusal ?? "the call names no procedure")]);
    const input = resolveArg(command.call.value, values);
    if (input.tag === "err") return err([problem([...at, "command", "call", "value"], input.error)]);
    return ok({ kind: "call", action: id, procedure: name, input: input.value, ...(command.into === undefined ? {} : { into: command.into }) });
  }
  const command: SetCommand = action.command;
  const got = resolveArg(command.value ?? ref("event"), values);
  if (got.tag === "err") return err([problem([...at, "command", "value"], got.error)]);
  const field = page.state[command.set];
  const checker = schemaChecker(field?.schema ?? false);
  if (checker.tag === "err") return err([problem(["state", command.set, "schema"], "the schema of the state field is bad")]);
  const fits = checker.value(got.value);
  if (fits.tag === "err") return err([problem([...at, "command", "value"], `the value does not fit the state field ${command.set}`)]);
  return ok({ kind: "set", action: id, field: command.set, value: got.value });
}
