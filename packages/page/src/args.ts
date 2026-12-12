// The JSON parts of a page: props, rows and the arguments of commands. In page/1 a page evaluates nothing. Thus props
// and rows hold no envelope, and an argument holds only literals and reference documents.

import { isEnvelope, isRecord, ref, type Envelope, type Json } from "@mark1russell7/coeval";
import { err, ok, type Result } from "@mark1russell7/optional";
import { PAGE_LIMITS, type Arg, type PageProblem } from "./format.ts";
import { foundText, problem, type Path } from "./problem.ts";

/** The steps of a reference to a state field, after the root: `["names", "state", field]`. */
export const STATE_ROOT: readonly ["names", "state"] = ["names", "state"];

/** This function gives the reference document of a state field of the page, and of a path in its value. */
export function stateRef(field: string, ...keys: readonly (string | number)[]): Envelope {
  return ref(...STATE_ROOT, field, ...keys);
}

/** This function gives the reference document of the payload of the event, or of a path in it. */
export function eventRef(...keys: readonly (string | number)[]): Envelope {
  return ref("event", ...keys);
}

/** The values that the references of an argument read. */
export interface ArgValues {
  /** The payload of the event that started the action. */
  readonly event?: Json;
  /** The values of the state fields of the page. */
  readonly state?: Readonly<Record<string, Json>>;
}

const isStep = (step: unknown): step is string | number =>
  typeof step === "string" || (typeof step === "number" && Number.isSafeInteger(step) && step >= 0);

const onlyKeys = (value: Readonly<Record<string, unknown>>, keys: readonly string[]): string | undefined =>
  Object.keys(value).find((key) => !keys.includes(key));

/**
 * This function gives the problems of a JSON value. With `envelopes: "none"`, an envelope is a problem (props and
 * rows). With `envelopes: "args"`, an envelope must be a reference document with a page root, or a literal document.
 */
export function jsonProblems(value: unknown, path: Path, mode: { readonly envelopes: "none" | "args"; readonly state: ReadonlySet<string> }): PageProblem[] {
  const out: PageProblem[] = [];
  const walk = (at: unknown, here: Path, depth: number, literal: boolean): void => {
    if (depth > PAGE_LIMITS.jsonDepth) {
      out.push(problem(here, `expected JSON of depth ${PAGE_LIMITS.jsonDepth} or less`));
      return;
    }
    if (at === null || typeof at === "boolean" || typeof at === "string") return;
    if (typeof at === "number") {
      if (!Number.isFinite(at)) out.push(problem(here, "expected a finite number"));
      return;
    }
    if (Array.isArray(at)) {
      at.forEach((item, i) => walk(item, [...here, i], depth + 1, literal));
      return;
    }
    if (!isRecord(at)) {
      out.push(problem(here, `expected a JSON value, found ${at === undefined ? "undefined" : typeof at}`));
      return;
    }
    if (!literal && isEnvelope(at)) {
      if (mode.envelopes === "none") {
        out.push(problem(here, "expected JSON with no envelope: page/1 evaluates nothing in props and rows"));
        return;
      }
      const extra = onlyKeys(at, ["type", "value"]);
      if (extra !== undefined) {
        out.push(problem([...here, extra], "expected a reference or a literal document with only the keys type and value"));
        return;
      }
      if (at.type === "lit") {
        walk(at.value, [...here, "value"], depth + 1, true);
        return;
      }
      if (at.type === "ref") {
        out.push(...refProblems(at.value, [...here, "value"], mode.state));
        return;
      }
      out.push(problem([...here, "type"], "expected the type ref or lit: an argument of page/1 holds no call and no other term"));
      return;
    }
    for (const key of Object.keys(at)) {
      if (!literal && mode.envelopes === "args" && key.startsWith("$")) {
        out.push(problem([...here, key], "expected no key that starts with $: a reference of a command is a ref document"));
        continue;
      }
      walk(at[key], [...here, key], depth + 1, literal);
    }
  };
  walk(value, path, 1, false);
  return out;
}

/**
 * This function gives the problems of the path of a reference document. The root is `event`, or `names` with the steps
 * `state` and the name of a state field of the page. The other roots of coeval are not open to a page.
 */
export function refProblems(list: unknown, path: Path, state: ReadonlySet<string>): PageProblem[] {
  const steps: readonly unknown[] = Array.isArray(list) ? list : [];
  if (steps.length === 0) return [problem(path, "expected a list of steps that starts with a root")];
  const bad = steps.findIndex((step) => !isStep(step));
  if (bad >= 0) return [problem([...path, bad], "expected a step that is a text or a whole number")];
  if (steps[0] === "event") return [];
  if (steps[0] === STATE_ROOT[0]) {
    if (steps[1] !== STATE_ROOT[1]) return [problem([...path, 1], "expected the step state after the root names")];
    const field = steps[2];
    if (typeof field !== "string" || !state.has(field)) return [problem([...path, 2], `expected the name of a state field of the page, found ${foundText(field)}`)];
    return [];
  }
  return [problem([...path, 0], `expected the root event or names, found ${foundText(steps[0])}`)];
}

const read = (root: Json | undefined, keys: readonly unknown[]): Result<Json, string> => {
  let at: Json | undefined = root;
  for (const key of keys) {
    if (Array.isArray(at) && typeof key === "number" && key < at.length) at = at[key] as Json;
    else if (isRecord(at) && typeof key === "string" && Object.hasOwn(at, key)) at = at[key];
    else return err(`the value has no step ${foundText(key)}`);
  }
  return at === undefined ? err("the value is absent") : ok(at);
};

/**
 * This function gives the value of an argument. A literal stays, a literal document gives its value, and a reference
 * reads the event or the state. A reference to an absent value gives an error, so a command does not start with a guess.
 */
export function resolveArg(arg: Arg, values: ArgValues): Result<Json, string> {
  if (arg === null || typeof arg !== "object") return ok(arg);
  if (Array.isArray(arg)) {
    const items: Json[] = [];
    for (const item of arg as readonly Json[]) {
      const got = resolveArg(item, values);
      if (got.tag === "err") return got;
      items.push(got.value);
    }
    return ok(items);
  }
  if (isEnvelope(arg) && arg.type === "lit") return ok(arg.value);
  if (isEnvelope(arg) && arg.type === "ref" && Array.isArray(arg.value)) {
    const steps = arg.value as readonly unknown[];
    if (steps[0] === "event") return read(values.event, steps.slice(1));
    if (steps[0] === STATE_ROOT[0] && steps[1] === STATE_ROOT[1]) return read(values.state ?? {}, steps.slice(2));
    return err(`the root ${foundText(steps[0])} is not open to a page`);
  }
  if (isEnvelope(arg)) return err("an argument of page/1 holds no call and no other term");
  const fields: Record<string, Json> = {};
  for (const [key, item] of Object.entries(arg)) {
    const got = resolveArg(item, values);
    if (got.tag === "err") return got;
    Object.defineProperty(fields, key, { value: got.value, enumerable: true, writable: true, configurable: true });
  }
  return ok(fields);
}
