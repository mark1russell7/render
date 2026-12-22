/**
 * The formula language: the text form of an expression. A profile of the syntax kit of coeval holds the rules, thus
 * `parse` and `print` of the kit read and write the text.
 *
 * - A literal is JSON, or `undefined`, `NaN`, `Infinity` or `-Infinity`.
 * - A reference is a path with dots: `self.cells`. A segment that is not a name goes in backticks: `` self.`my key` ``.
 *   Inside `fn(["x"], ...)`, a path that starts with `x` reads the parameter (`names`). Each other path reads the
 *   host (`world`).
 * - An application is a call: `textView(get(self.cells, "value"), self.setCell)`. The forms `if`, `and`, `or`, `fn`
 *   and `record` are the constructs of the kernel (`app`). An op name that is not a plain name goes in backticks: `` `+`(1, 2, 3) ``.
 * - The ops `* /`, `+ -` and `< > <= >=` with two arguments are infix, in that order of precedence.
 */
import type { Envelope, Json, SyntaxIssue, SyntaxProfile } from "@mark1russell7/coeval";
import { isEnvelope, isKey, parse, print, typePath } from "@mark1russell7/coeval";
import type { Expr } from "./expr.ts";
import { app, lit, literalOf, opOf } from "./expr.ts";

/**
 * The deepest nesting of the text and of a document that the formatter writes. The parser of the kit reads this depth
 * on the default stack of a browser and of Node. The kernel evaluates a deeper document, with a limit of 1000 levels.
 */
const MAX_DEPTH = 512;

/** The text of a part that the formula language cannot write, for example a `let`. The parser refuses it. */
const NO_TEXT = "…";

/** The reference that stands for a part without a text. Its pattern reads no text, thus only the formatter uses it. */
const HOLE: Json = { type: "ref", value: ["hole"] };

/**
 * The syntax of the formula language, as a profile of the syntax kit of coeval. Each name is a path from `world`.
 * `parseExpr` gives a parameter of a `fn` its root `names`, because the profile has no scope.
 */
export const FORMULA_SYNTAX: SyntaxProfile = {
  operators: [
    ...["<", ">", "<=", ">="].map((symbol) => ({ symbol, fixity: "infix", prec: 1, kind: `ops.${symbol}` }) as const),
    ...["+", "-"].map((symbol) => ({ symbol, fixity: "infix", prec: 2, kind: `ops.${symbol}` }) as const),
    ...["*", "/"].map((symbol) => ({ symbol, fixity: "infix", prec: 3, kind: `ops.${symbol}` }) as const),
  ],
  literals: {
    data: true,
    signed: "words",
    words: { true: true, false: false, null: null, undefined, NaN: Number.NaN, Infinity: Number.POSITIVE_INFINITY },
  },
  refs: {
    bare: "world",
    roots: [],
    dollar: true,
    patterns: [
      { pattern: /\./, read: () => ["world"], write: (path) => (path.length === 1 && path[0] === "world" ? "." : undefined) },
      { pattern: /(?!)/, read: () => ["hole"], write: (path) => (path[0] === "hole" ? NO_TEXT : undefined) },
    ],
  },
  calls: {
    quoted: true,
    forms: [
      { name: "if", kind: "if", fields: ["test", "then", "else"], min: 2 },
      { name: "and", kind: "and" },
      { name: "or", kind: "or" },
      { name: "fn", kind: "fn", fields: ["params", "body"] },
      { name: "record", kind: "record", args: "pairs" },
    ],
  },
  // The parser counts a literal or a reference as a level of its own.
  maxDepth: MAX_DEPTH + 1,
};

/**
 * The result of `parseExpr`: an expression, or the reason of the failure and its character offset. `issues` has each
 * issue of the text in the order of the offsets, and `message` and `offset` are the first one.
 */
export type ParseResult =
  | { readonly ok: true; readonly expr: Expr }
  | { readonly ok: false; readonly message: string; readonly offset: number; readonly issues: readonly SyntaxIssue[] };

type Fields = Readonly<Record<string, Json>>;
type Scope = ReadonlySet<string>;

/** This function gives a record of the same keys with a new value for each. It makes own properties, thus a key `__proto__` stays a key. */
const mapFields = (fields: Fields, change: (value: Json) => Json): Json =>
  Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, change(value)]));

/** This function gives the names of a list of different texts, or `undefined` for another value. */
const paramsOf = (value: unknown): readonly string[] | undefined =>
  Array.isArray(value) && value.every((each) => typeof each === "string") && new Set(value).size === value.length ? value : undefined;

/** This function gives the scope inside a `fn` with these parameters. */
const within = (scope: Scope, params: readonly string[]): Scope => new Set([...scope, ...params]);

/** The names of the calls that make a construct of the kernel. */
const FORMS: ReadonlySet<string> = new Set(["if", "and", "or", "fn", "record"]);

/**
 * This function gives the construct of an op with the name of a form, for example `ops.if` with three arguments. Such
 * documents come from version 0.1.1 and from a name in backticks. Another document gives `undefined`.
 */
const constructOf = (doc: Envelope): Expr | undefined => {
  const op = opOf(doc);
  if (op === undefined || !FORMS.has(op) || !Array.isArray(doc.value)) return undefined;
  const made = app(op, ...(doc.value as readonly unknown[]).map((arg) => (isEnvelope(arg) ? (arg as Expr) : lit(arg))));
  return opOf(made) === undefined ? made : undefined;
};

// === Format ===

/** This function gives a segment as the step that the profile writes. A segment of digits is a number in the text. */
const step = (segment: string, index: number): Json => (index > 0 && /^[0-9]+$/.test(segment) && String(Number(segment)) === segment ? Number(segment) : segment);

/** This function gives a literal as data that the text writes. A value that JSON cannot write becomes `undefined`. */
const literalData = (value: unknown): Json => {
  const special = lit(value);
  if (special.type !== "lit") return special;
  try {
    const text = JSON.stringify(value) as string | undefined;
    return text === undefined ? lit(undefined) : { type: "lit", value: JSON.parse(text) as Json };
  } catch {
    return lit(undefined);
  }
};

/** This function gives a reference as a path from `world`, or a hole when the text reads it as another reference. */
const refData = (value: Json, scope: Scope): Json => {
  if (!Array.isArray(value)) return HOLE;
  const [root, ...steps] = value as readonly Json[];
  if (!steps.every(isKey)) return HOLE;
  const path = steps.map(String);
  const bound = path[0] !== undefined && scope.has(path[0]);
  // A names path reads a parameter of an enclosing fn. A world path must not have the name of such a parameter.
  return root === (bound ? "names" : "world") ? { type: "ref", value: ["world", ...path.map(step)] } : HOLE;
};

/** This function gives the document that the profile writes for a term. A part without a text becomes a hole. */
const writable = (term: unknown, depth: number, scope: Scope): Json => {
  if (depth > MAX_DEPTH) return HOLE;
  if (!isEnvelope(term)) return literalData(term);
  const literal = literalOf(term);
  if (literal !== undefined) return literalData(literal.value);
  const doc = term as Envelope;
  const value = doc.value;
  if (doc.name !== undefined || doc.own !== undefined) return HOLE;
  const sub = (child: Json): Json => writable(child, depth + 1, scope);
  const construct = constructOf(doc);
  if (construct !== undefined) return writable(construct, depth, scope);
  const op = opOf(doc);
  if (op !== undefined) return Array.isArray(value) ? { type: ["ops", ...op.split(".")], value: value.map(sub) } : HOLE;
  const keys = typePath(doc.type);
  const kind = keys?.length === 1 ? String(keys[0]) : "";
  if (kind === "ref") return refData(value, scope);
  if (kind === "and" || kind === "or") return Array.isArray(value) ? { type: kind, value: value.map(sub) } : HOLE;
  if (value === null || typeof value !== "object" || Array.isArray(value)) return HOLE;
  const fields = value as Fields;
  if (kind === "record") return { type: kind, value: mapFields(fields, sub) };
  const names = Object.keys(fields).toSorted().join();
  if (kind === "if") return names === "test,then" || names === "else,test,then" ? { type: kind, value: mapFields(fields, sub) } : HOLE;
  const params = kind === "fn" && names === "body,params" ? paramsOf(fields["params"]) : undefined;
  if (params === undefined) return HOLE;
  return { type: "fn", value: { params: [...params], body: writable(fields["body"], depth + 1, within(scope, params)) } };
};

/**
 * This function gives the canonical one-line text of an expression. `parseExpr` reads the text back to an equal
 * document. Three limits apply. A literal that JSON cannot write gives `undefined`, and a special value inside an
 * array or an object gives its JSON form. A part that the text cannot write gives `…`, which is not valid text.
 * Examples are a `let`, a `list`, a `call` construct and a part deeper than 512 levels.
 */
export const formatExpr = (e: Expr): string => {
  const text = print(FORMULA_SYNTAX, writable(e, 0, new Set()));
  return text.ok ? text.value : NO_TEXT;
};

// === Parse ===

/** The stop of a document that is deeper than the kernel evaluates, for example a long chain of `+`. */
class TooDeep extends Error {}

/** This function gives each reference its root and each segment its text. `depth` is the level of the term. */
const resolved = (term: Json, depth: number, scope: Scope): Json => {
  if (depth > MAX_DEPTH) throw new TooDeep();
  if (!isEnvelope(term) || literalOf(term) !== undefined) return term;
  const construct = constructOf(term);
  if (construct !== undefined) return resolved(construct, depth, scope);
  const { type, value } = term;
  const sub = (child: Json): Json => resolved(child, depth + 1, scope);
  if (type === "ref") {
    const path = (value as readonly Json[]).slice(1).map(String);
    return { type, value: [path[0] !== undefined && scope.has(path[0]) ? "names" : "world", ...path] };
  }
  if (type === "fn") {
    const { params, body } = value as Fields;
    const names = paramsOf(params);
    // A fn without a list of different names is not the construct. It stays an op, thus the evaluation names the fault.
    if (names === undefined) return { type: ["ops", "fn"], value: [sub(params as Json), sub(body as Json)] };
    return { type, value: { params: [...names], body: resolved(body as Json, depth + 1, within(scope, names)) } };
  }
  return { type, value: Array.isArray(value) ? value.map(sub) : mapFields(value as Fields, sub) };
};

const failure = (issues: readonly SyntaxIssue[]): ParseResult => {
  const [first] = issues;
  return { ok: false, message: first?.message ?? "The text is not valid.", offset: first?.offset ?? 0, issues };
};

/**
 * This function reads the text of a formula and gives the expression. It does not throw. A failure gives a
 * message and the 0-based character offset of the problem.
 */
export const parseExpr = (text: string): ParseResult => {
  const result = parse(FORMULA_SYNTAX, text);
  if (!result.ok) return failure(result.issues);
  try {
    const doc = resolved(result.doc, 0, new Set());
    return { ok: true, expr: isEnvelope(doc) ? doc : lit(doc) };
  } catch (error) {
    if (!(error instanceof TooDeep)) throw error;
    return failure([{ offset: 0, length: text.length, message: `The expression is deeper than ${String(MAX_DEPTH)} levels.` }]);
  }
};
