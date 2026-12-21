// The check of the form of a page. It needs no facts of a host: a read on any host accepts a page that passes it. The
// write check of a host (host.ts) adds the catalog and the procedures.

import { isEnvelope, isRecord, isTypeRef, stored, typePath } from "@mark1russell7/coeval";
import { err, ok, type Result } from "@mark1russell7/optional";
import { readTime } from "@mark1russell7/optional/read";
import { schemaChecker } from "@mark1russell7/optional/schema";
import { checkBinding } from "@mark1russell7/splay/bind";
import { SHAPES, type Shape } from "@mark1russell7/splay/shapes";
import { jsonProblems, plainData, storedPointer } from "./args.ts";
import { PAGE_FORMAT, PAGE_LIMITS, PAGE_TYPE, STORE_KEYS, type PageProblem, type PageValue, type StoredPage } from "./format.ts";
import { foundText, problem, under, type Path } from "./problem.ts";

/** The options of the check of a page. */
export interface ReadOptions {
  /** The shapes that a binding can name. The default is the shapes of splay. */
  readonly shapes?: readonly Shape[];
}

/** The rule of a key of a block, a binding or a state field. */
export const KEY_RULE: RegExp = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

/** The rule of the id of a component record, from the catalog of components. */
const VIEW_RULE = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;

/** The rule of the id of a page. */
const PAGE_ID_RULE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

const UNSAFE = new Set(["constructor", "prototype", "__proto__"]);

const VALUE_KEYS = ["title", "layout", "blocks", "bindings", "actions", "state"];
const BLOCK_KEYS = ["view", "major", "props", "bind", "rows", "title", "note", "showIf"];
const STATE_KEYS = ["schema", "initial", "keep"];
const ACTION_KEYS = ["id", "label", "icon", "current", "disabled", "on", "command"];

const ENVELOPE_WORDS: Readonly<Record<string, string>> = {
  name: "expected no name: a page envelope has only type and value",
  own: "expected no own entries: page/1 evaluates nothing",
};

const CONFIRM_WORDS = "page/1 has no confirm words: an action of page/1 starts no write, and the site writes the confirm words of a write";

const isKey = (key: string): boolean => KEY_RULE.test(key) && !UNSAFE.has(key);
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";
const isWhole = (value: unknown, min: number): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= min;

/** This function gives a problem for each key of a record that is not in the list. */
function extraKeys(value: Readonly<Record<string, unknown>>, keys: readonly string[], path: Path, words?: Readonly<Record<string, string>>): PageProblem[] {
  return Object.keys(value)
    .filter((key) => !keys.includes(key))
    .map((key) => problem([...path, key], words?.[key] ?? `expected no key ${key}: the keys are ${keys.join(", ")}`));
}

/** This function checks the keys of a record of named items and gives the keys that pass. */
function keysOf(value: Readonly<Record<string, unknown>>, path: Path, limit: number | undefined, out: PageProblem[]): string[] {
  const keys = Object.keys(value);
  if (limit !== undefined && keys.length > limit) out.push(problem(path, `expected ${limit} items or less, found ${keys.length}`));
  const good: string[] = [];
  for (const key of keys) {
    if (isKey(key)) good.push(key);
    else out.push(problem([...path, key], "expected a key of a letter, then letters, digits, - or _ (64 or less), and not constructor or prototype"));
  }
  return good;
}

function stateProblems(state: unknown, out: PageProblem[]): Set<string> {
  const names = new Set<string>();
  if (!isRecord(state)) {
    out.push(problem(["state"], "expected a record of state fields"));
    return names;
  }
  for (const key of keysOf(state, ["state"], undefined, out)) {
    names.add(key);
    const at = ["state", key];
    const field = state[key];
    if (!isRecord(field)) {
      out.push(problem(at, "expected a state field: a record with schema, and with initial and keep as options"));
      continue;
    }
    out.push(...extraKeys(field, STATE_KEYS, at));
    if (!Object.hasOwn(field, "schema")) {
      out.push(problem([...at, "schema"], "expected the JSON Schema of the value"));
      continue;
    }
    if (field["keep"] !== undefined && field["keep"] !== "view" && field["keep"] !== "link") out.push(problem([...at, "keep"], "expected view or link"));
    const checker = schemaChecker(field["schema"]);
    if (checker.tag === "err") {
      for (const p of checker.error) out.push({ pointer: problem([...at, "schema"], "").pointer + p.pointer, words: p.problem });
      continue;
    }
    if (field["initial"] === undefined) continue;
    const json = jsonProblems(field["initial"], [...at, "initial"], { envelopes: "none", state: names });
    if (json.length > 0) {
      out.push(...json);
      continue;
    }
    const initial = field["initial"];
    const fits = checker.value(plainData(initial));
    if (fits.tag === "err") for (const e of fits.error) out.push({ pointer: problem([...at, "initial"], "").pointer + storedPointer(initial, e.pointer), words: `the initial value does not fit the schema (${e.keyword})` });
  }
  return names;
}

/** This function walks the arguments of a source of a binding: each `{ $state }` names a state field of the page. */
function sourceArgProblems(args: unknown, path: Path, state: ReadonlySet<string>, out: PageProblem[]): void {
  if (Array.isArray(args)) {
    args.forEach((item, i) => sourceArgProblems(item, [...path, i], state, out));
    return;
  }
  if (!isRecord(args)) return;
  if (isEnvelope(args)) {
    out.push(problem(path, "expected an argument of a binding with no envelope: a binding uses { $state } and { $event }"));
    return;
  }
  const name = args["$state"];
  if (typeof name === "string" && !state.has(name)) out.push(problem([...path, "$state"], `expected the name of a state field of the page, found ${name}`));
  for (const [key, item] of Object.entries(args)) if (!key.startsWith("$")) sourceArgProblems(item, [...path, key], state, out);
}

function bindingProblems(bindings: unknown, state: ReadonlySet<string>, shapes: readonly Shape[], out: PageProblem[]): Set<string> {
  const names = new Set<string>();
  if (!isRecord(bindings)) {
    out.push(problem(["bindings"], "expected a record of bindings"));
    return names;
  }
  for (const key of keysOf(bindings, ["bindings"], PAGE_LIMITS.bindings, out)) {
    names.add(key);
    const at = ["bindings", key];
    const checked = checkBinding(bindings[key], shapes);
    if (checked.tag === "err") {
      out.push(problem([...at, ...checked.error.path], `expected ${checked.error.expected}, found ${checked.error.found}`));
      continue;
    }
    const binding = checked.value;
    binding.steps?.forEach((step, i) => {
      if (step.budgetMs === undefined) out.push(problem([...at, "steps", i, "budgetMs"], "expected the time budget of the step in milliseconds"));
    });
    if (binding.source.args !== undefined) sourceArgProblems(binding.source.args, [...at, "source", "args"], state, out);
  }
  return names;
}

function showIfProblems(showIf: unknown, path: Path, state: ReadonlySet<string>, bindings: ReadonlySet<string>, out: PageProblem[]): void {
  if (!isRecord(showIf) || Object.keys(showIf).length !== 1) {
    out.push(problem(path, "expected { state: name } or { bind: name }"));
    return;
  }
  if (Object.hasOwn(showIf, "state")) {
    if (typeof showIf["state"] !== "string" || !state.has(showIf["state"])) out.push(problem([...path, "state"], `expected the name of a state field of the page, found ${foundText(showIf["state"])}`));
  } else if (Object.hasOwn(showIf, "bind")) {
    if (typeof showIf["bind"] !== "string" || !bindings.has(showIf["bind"])) out.push(problem([...path, "bind"], `expected the key of a binding of the page, found ${foundText(showIf["bind"])}`));
  } else {
    out.push(problem(path, "expected { state: name } or { bind: name }"));
  }
}

function blockProblems(blocks: unknown, state: ReadonlySet<string>, bindings: ReadonlySet<string>, out: PageProblem[]): Set<string> {
  const names = new Set<string>();
  if (!isRecord(blocks)) {
    out.push(problem(["blocks"], "expected a record of blocks"));
    return names;
  }
  for (const key of keysOf(blocks, ["blocks"], PAGE_LIMITS.blocks, out)) {
    names.add(key);
    const at = ["blocks", key];
    const block = blocks[key];
    if (!isRecord(block)) {
      out.push(problem(at, "expected a block: a record with view"));
      continue;
    }
    out.push(...extraKeys(block, BLOCK_KEYS, at));
    if (typeof block["view"] !== "string" || !VIEW_RULE.test(block["view"])) out.push(problem([...at, "view"], "expected the id of a component record, for example chart.time-series"));
    if (block["major"] !== undefined && !isWhole(block["major"], 0)) out.push(problem([...at, "major"], "expected a whole number of 0 or more"));
    if (block["props"] !== undefined) out.push(...jsonProblems(block["props"], [...at, "props"], { envelopes: "none", state }));
    if (block["rows"] !== undefined) out.push(...jsonProblems(block["rows"], [...at, "rows"], { envelopes: "none", state }));
    if (block["bind"] !== undefined) {
      if (typeof block["bind"] !== "string" || !bindings.has(block["bind"])) out.push(problem([...at, "bind"], `expected the key of a binding of the page, found ${foundText(block["bind"])}`));
      if (block["rows"] !== undefined) out.push(problem([...at, "rows"], "expected bind or rows, not the two"));
    }
    if (block["title"] !== undefined && typeof block["title"] !== "string") out.push(problem([...at, "title"], "expected a text"));
    if (block["note"] !== undefined && typeof block["note"] !== "string") out.push(problem([...at, "note"], "expected a text"));
    if (block["showIf"] !== undefined) showIfProblems(block["showIf"], [...at, "showIf"], state, bindings, out);
  }
  return names;
}

// With `blocks`, the walk also checks that each placed key names a block of the page. With no `blocks`, it checks only
// the form of the layout: the kinds, the depth and the text of each key.
function layoutProblems(layout: unknown, blocks: ReadonlySet<string> | undefined, out: PageProblem[], root: Path = ["layout"]): void {
  const placed = new Map<string, Path>();
  const walk = (node: unknown, path: Path, depth: number): void => {
    if (depth > PAGE_LIMITS.layoutDepth) {
      out.push(problem(path, `expected a layout of depth ${PAGE_LIMITS.layoutDepth} or less`));
      return;
    }
    const keys = isRecord(node) ? Object.keys(node) : [];
    if (!isRecord(node) || keys.length !== 1) {
      out.push(problem(path, "expected one of { row }, { column }, { tabs } or { block }"));
      return;
    }
    const kind = keys[0] as string;
    const inner = node[kind];
    if (kind === "row" || kind === "column") {
      if (!Array.isArray(inner)) out.push(problem([...path, kind], "expected a list of layout nodes"));
      // `Array.from` gives `undefined` for a hole. `forEach` skips a hole, and the JSON copy of a change makes it `null`.
      else Array.from(inner).forEach((child, i) => walk(child, [...path, kind, i], depth + 1));
    } else if (kind === "tabs") {
      if (!Array.isArray(inner) || inner.length === 0) {
        out.push(problem([...path, kind], "expected a list of one tab or more"));
        return;
      }
      Array.from(inner).forEach((tab: unknown, i) => {
        const at = [...path, kind, i];
        if (!isRecord(tab)) {
          out.push(problem(at, "expected a tab: { label, node }"));
          return;
        }
        out.push(...extraKeys(tab, ["label", "node"], at));
        if (!isText(tab["label"])) out.push(problem([...at, "label"], "expected the label of the tab"));
        walk(tab["node"], [...at, "node"], depth + 1);
      });
    } else if (kind === "block") {
      if (typeof inner !== "string" || (blocks !== undefined && !blocks.has(inner))) {
        out.push(problem([...path, kind], `expected the key of a block of the page, found ${foundText(inner)}`));
        return;
      }
      if (placed.has(inner)) out.push(problem([...path, kind], `expected one place for each block: the layout places ${inner} two times`));
      else placed.set(inner, path);
    } else {
      out.push(problem([...path, kind], "expected one of { row }, { column }, { tabs } or { block }"));
    }
  };
  walk(layout, root, 1);
  if (blocks === undefined) return;
  for (const key of blocks) if (!placed.has(key)) out.push(problem(["blocks", key], `expected a place in the layout for the block ${key}`));
}

function commandProblems(command: unknown, path: Path, state: ReadonlySet<string>, out: PageProblem[]): void {
  if (!isRecord(command)) {
    out.push(problem(path, "expected a command: { call, into } or { set, value }"));
    return;
  }
  const words = { confirm: CONFIRM_WORDS };
  if (Object.hasOwn(command, "call")) {
    out.push(...extraKeys(command, ["call", "into"], path, words));
    const call = command["call"];
    const at = [...path, "call"];
    if (!isEnvelope(call)) {
      out.push(problem(at, "expected a call envelope: { type: the path of a procedure, value: the input }"));
    } else {
      out.push(...extraKeys(call, ["type", "value"], at));
      const steps = isTypeRef(call.type) ? typePath(call.type) : undefined;
      if (steps === undefined || !steps.every((step) => typeof step === "string" && step !== "") || call.type === "ref" || call.type === "lit") {
        out.push(problem([...at, "type"], "expected the path of a procedure: a text or a list of texts"));
      }
      out.push(...jsonProblems(call.value, [...at, "value"], { envelopes: "args", state }));
    }
    if (command["into"] !== undefined && (typeof command["into"] !== "string" || !state.has(command["into"]))) {
      out.push(problem([...path, "into"], `expected the name of a state field of the page, found ${foundText(command["into"])}`));
    }
    return;
  }
  if (Object.hasOwn(command, "set")) {
    out.push(...extraKeys(command, ["set", "value"], path, words));
    if (typeof command["set"] !== "string" || !state.has(command["set"])) out.push(problem([...path, "set"], `expected the name of a state field of the page, found ${foundText(command["set"])}`));
    if (command["value"] !== undefined) out.push(...jsonProblems(command["value"], [...path, "value"], { envelopes: "args", state }));
    return;
  }
  out.push(...extraKeys(command, [], path, words));
  if (Object.keys(command).length === 0) out.push(problem(path, "expected a command: { call, into } or { set, value }"));
}

function actionProblems(actions: unknown, blocks: ReadonlySet<string>, state: ReadonlySet<string>, out: PageProblem[]): void {
  if (!Array.isArray(actions)) {
    out.push(problem(["actions"], "expected a list of actions"));
    return;
  }
  if (actions.length > PAGE_LIMITS.actions) out.push(problem(["actions"], `expected ${PAGE_LIMITS.actions} actions or less, found ${actions.length}`));
  const ids = new Set<string>();
  actions.forEach((action: unknown, i) => {
    const at = ["actions", i];
    if (!isRecord(action)) {
      out.push(problem(at, "expected an action: { id, label, on, command }"));
      return;
    }
    out.push(...extraKeys(action, ACTION_KEYS, at, { children: "expected no children: a page action is a leaf", confirm: CONFIRM_WORDS }));
    if (!isText(action["id"]) || action["id"].length > 64) out.push(problem([...at, "id"], "expected the id of the action (64 or less)"));
    else if (ids.has(action["id"])) out.push(problem([...at, "id"], `expected one action for each id: ${action["id"]} is two times`));
    else ids.add(action["id"]);
    if (!isText(action["label"])) out.push(problem([...at, "label"], "expected the name of the action"));
    if (action["icon"] !== undefined && typeof action["icon"] !== "string") out.push(problem([...at, "icon"], "expected the name of an icon"));
    for (const flag of ["current", "disabled"]) if (action[flag] !== undefined && typeof action[flag] !== "boolean") out.push(problem([...at, flag], "expected true or false"));
    const on = action["on"];
    if (!isRecord(on)) out.push(problem([...at, "on"], "expected { block, event }"));
    else {
      out.push(...extraKeys(on, ["block", "event"], [...at, "on"]));
      if (typeof on["block"] !== "string" || !blocks.has(on["block"])) out.push(problem([...at, "on", "block"], `expected the key of a block of the page, found ${foundText(on["block"])}`));
      if (!isText(on["event"])) out.push(problem([...at, "on", "event"], "expected the name of an event of the block"));
    }
    commandProblems(action["command"], [...at, "command"], state, out);
  });
}

/**
 * This function gives the problems of the form of a layout: the kinds of its nodes, its depth and the text of each
 * block key. It does not check that a key names a block of a page. The pointers start at `root`.
 */
export function layoutShapeProblems(layout: unknown, root: Path = []): PageProblem[] {
  const out: PageProblem[] = [];
  layoutProblems(layout, undefined, out, root);
  return out;
}

/**
 * This function gives the problems of the value of a page envelope. The pointers start at the value. A value with no
 * problem is a `PageValue`.
 */
export function valueProblems(value: unknown, options: ReadOptions = {}): PageProblem[] {
  if (!isRecord(value)) return [problem([], "expected the value of a page: { title, layout, blocks, bindings, actions, state }")];
  const out: PageProblem[] = extraKeys(value, VALUE_KEYS, []);
  for (const key of VALUE_KEYS) if (!Object.hasOwn(value, key)) out.push(problem([key], `expected the key ${key}`));
  if (typeof value["title"] !== "string") out.push(problem(["title"], "expected a text"));
  else if (value["title"].length > PAGE_LIMITS.title) out.push(problem(["title"], `expected ${PAGE_LIMITS.title} characters or less`));
  const state = stateProblems(value["state"], out);
  const bindings = bindingProblems(value["bindings"], state, options.shapes ?? SHAPES, out);
  const blocks = blockProblems(value["blocks"], state, bindings, out);
  layoutProblems(value["layout"], blocks, out);
  actionProblems(value["actions"], blocks, state, out);
  return out;
}

/** This function reads the value of a page envelope, or gives its problems. */
export function readValue(value: unknown, options: ReadOptions = {}): Result<PageValue, readonly PageProblem[]> {
  const problems = valueProblems(value, options);
  return problems.length === 0 ? ok(value as PageValue) : err(problems);
}

/** This function gives the number of a format text `page/<n>`, or `undefined` for another text. */
export function formatNumber(format: unknown): number | undefined {
  const match = typeof format === "string" ? /^page\/([1-9]\d{0,5}|0)$/.exec(format) : null;
  return match === null ? undefined : Number(match[1]);
}

/**
 * This function gives the problems of a stored page: the envelope, the store keys and the value. A page of an older
 * format goes through `upgradeFormat` first. A page of a newer format gives a problem: this reader does not know it.
 */
export function pageProblems(data: unknown, options: ReadOptions = {}): PageProblem[] {
  if (!isRecord(data)) return [problem([], "expected a stored page: a record with the keys of the envelope and of the store")];
  // A document of another type gives one problem: this reader does not know its other keys.
  if (data["type"] !== PAGE_TYPE) return [problem(["type"], `expected the type ${PAGE_TYPE}`)];
  const out: PageProblem[] = extraKeys(data, [...STORE_KEYS, "type", "value"], [], ENVELOPE_WORDS);
  const read = stored(data, STORE_KEYS);
  if (read === undefined) {
    if (!Object.hasOwn(data, "value")) out.push(problem(["value"], "expected the value of the page"));
    return out.length > 0 ? out : [problem([], "expected a stored envelope")];
  }
  const { header } = read;
  const number = formatNumber(header["format"]);
  if (number === undefined) out.push(problem(["format"], `expected the format ${PAGE_FORMAT}`));
  else if (number > 1) return [problem(["format"], `expected the format ${PAGE_FORMAT} or older: this reader does not know ${foundText(header["format"])}`)];
  else if (number < 1) out.push(problem(["format"], `expected the format ${PAGE_FORMAT}: upgradeFormat changes an older page first`));
  if (typeof header["id"] !== "string" || !PAGE_ID_RULE.test(header["id"])) out.push(problem(["id"], "expected the id of the page: a letter or digit, then letters, digits, ., - or _ (128 or less)"));
  if (!isWhole(header["version"], 1)) out.push(problem(["version"], "expected the version of the document: a whole number of 1 or more"));
  if (readTime(header["updated"]) === undefined) out.push(problem(["updated"], "expected the time of the last version: an ISO 8601 text with a zone"));
  if (!isText(header["workspace"])) out.push(problem(["workspace"], "expected the workspace of the page"));
  if (header["edition"] !== undefined && !isWhole(header["edition"], 1)) out.push(problem(["edition"], "expected the edition of a shipped page: a whole number of 1 or more"));
  out.push(...under(["value"], valueProblems(data["value"], options)));
  return out;
}

/** This function reads a stored page, or gives its problems. */
export function readPage(data: unknown, options: ReadOptions = {}): Result<StoredPage, readonly PageProblem[]> {
  const problems = pageProblems(data, options);
  return problems.length === 0 ? ok(data as StoredPage) : err(problems);
}
