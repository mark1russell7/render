/**
 * The store of plain data, the entry `/plain`: a node store with no evaluator. Its expressions are only data: a
 * literal (`lit`), a reference to a node (`ref`) and a record of them (`record`). The store, its epochs and its
 * operations are the ones of the root entry. Only the language is different.
 *
 * Use it on a page that evaluates no formula. The kernel of coeval is approximately 30 kB of compressed code, and
 * this entry does not import it. A test compares each document of this language with the kernel.
 */
import { isEnvelope } from "@mark1russell7/coeval";
import type { Expr } from "@mark1russell7/render-dsl";
import { literalOf } from "@mark1russell7/render-dsl";
import { isSome } from "@mark1russell7/render-optional";
import { makeState, publicStore, type ReadPath, type StoreLanguage, type StorePlan } from "./engine.ts";
import { isPlainObject } from "./equality.ts";
import { defaultOps } from "./ops.ts";
import type { DepPath, NodeStore, StoreOptions } from "./types.ts";

export type { DepPath, EpochStats, Node, NodeId, NodeOps, NodeStore } from "./types.ts";
export { addNode, batch, fillMany, forkStore, getNode, readValue, removeNode, setExpr, setValue } from "./writes.ts";

/** The options of `plainStore`: the reactive semantics. The store has no op registry, because no document names an op. */
export type PlainStoreOptions = Pick<StoreOptions, "nodeOps">;

/** An expression of the language after its read: a literal, a path of the store, or a record of fields. */
type Plain =
  | { readonly kind: "lit"; readonly value: unknown }
  | { readonly kind: "ref"; readonly path: DepPath }
  | { readonly kind: "record"; readonly fields: readonly (readonly [string, Plain])[] };

/** This function stops a write whose expression is not in the language. A store that skips it shows no value and no reason. */
const refuse = (what: string): never => {
  throw new Error(`the plain store evaluates only lit, ref and record documents, and it got ${what}: use nodeStore`);
};

const isPath = (value: unknown): value is readonly [string, string, ...string[]] =>
  Array.isArray(value) && value.length > 1 && value[0] === "world" && value.every((key) => typeof key === "string");

/** This function reads a document. A document with a name or with own entries is not data only, so it is refused. */
const readPlain = (doc: unknown): Plain => {
  if (!isEnvelope(doc)) return refuse("a value that is not a document");
  if (doc.name !== undefined || doc.own !== undefined) return refuse("a document with a name or with own entries");
  const literal = literalOf(doc);
  if (literal !== undefined) return { kind: "lit", value: literal.value };
  if (doc.type === "ref" && isPath(doc.value)) return { kind: "ref", path: doc.value.slice(1) };
  if (doc.type === "record" && isPlainObject(doc.value)) {
    return { kind: "record", fields: Object.entries(doc.value).map(([name, field]) => [name, readField(field)] as const) };
  }
  return refuse(`the type ${JSON.stringify(doc.type)}`);
};

/** This function reads a field of a record. A field that is not an envelope is its own value, also a list that holds documents. */
const readField = (field: unknown): Plain => (isEnvelope(field) ? readPlain(field) : { kind: "lit", value: field });

type Evaluated = ReturnType<StorePlan["evaluate"]>;

const evaluatePlain = (doc: Plain, read: ReadPath): Evaluated => {
  if (doc.kind === "lit") return { ok: true, value: doc.value };
  if (doc.kind === "ref") {
    const found = read(doc.path);
    return isSome(found) ? { ok: true, value: found.value } : { ok: false };
  }
  // fromEntries makes own data properties, thus a field "__proto__" stays a field. A field with no value is not in the record.
  const fields: (readonly [string, unknown])[] = [];
  for (const [name, field] of doc.fields) {
    const got = evaluatePlain(field, read);
    if (got.ok) fields.push([name, got.value]);
  }
  return { ok: true, value: Object.fromEntries(fields) };
};

const pathsOf = (doc: Plain): readonly DepPath[] => (doc.kind === "ref" ? [doc.path] : doc.kind === "record" ? doc.fields.flatMap(([, field]) => pathsOf(field)) : []);

/** The language of the data documents. The context of an evaluation is the read function of the store. */
const PLAIN: StoreLanguage = {
  compiler: () => (expr: Expr) => {
    const doc = readPlain(expr);
    return { evaluate: (read) => evaluatePlain(doc, read as ReadPath) };
  },
  context: (read) => read,
  readsOf: (expr) => {
    const seen = new Set<string>();
    return pathsOf(readPlain(expr)).filter((path) => {
      const key = JSON.stringify(path);
      return !seen.has(key) && seen.add(key);
    });
  },
};

/**
 * This function makes an empty store of plain data. A write of an expression that is not a `lit`, a `ref` or a
 * `record` throws, because this entry has no evaluator for it.
 */
export const plainStore = (options: PlainStoreOptions = {}): NodeStore => publicStore(makeState(PLAIN, options.nodeOps ?? defaultOps, {}));
