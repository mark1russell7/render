/**
 * The store with the full language of render: the kernel of coeval compiles each expression, finds its references and
 * evaluates it. This file is the only file of the package that imports the evaluator.
 */
import type { HostThing } from "@mark1russell7/coeval";
import { THING, context, prepare, refsOf } from "@mark1russell7/coeval";
import type { Expr } from "@mark1russell7/render-dsl";
import { NO_VALUE, isLiteral, machineOf, renderWorld } from "@mark1russell7/render-dsl";
import { isSome } from "@mark1russell7/render-optional";
import { makeState, publicStore, type ReadPath, type StoreLanguage } from "./engine.ts";
import { defaultOps } from "./ops.ts";
import type { DepPath, NodeStore, StoreOptions } from "./types.ts";

/**
 * This function makes the host thing of a store: the root `world` of its expressions. The kernel gives it each
 * `world` path in one call (`resolve`). The store has no value of its own (`NO_VALUE`).
 */
const storeThing = (read: ReadPath): HostThing => ({
  [THING]: true,
  label: "node store",
  deref: (key) => {
    const found = read([key]);
    return isSome(found) ? found.value : undefined;
  },
  toJson: () => NO_VALUE,
  resolve: (keys) => {
    const found = read(keys);
    return isSome(found) ? { thing: found.value } : undefined;
  },
});

const NO_READS: readonly DepPath[] = Object.freeze([]);

/**
 * This function gives the read paths of an expression: the `world` references that the kernel finds (`refsOf`).
 * The paths have no duplicates and keep the order of the first read. A parameter of a `fn` is not a read.
 */
export const readsOf = (expr: Expr): readonly DepPath[] => {
  if (isLiteral(expr)) return NO_READS;
  const out: DepPath[] = [];
  const seen = new Set<string>();
  for (const use of refsOf(renderWorld, expr)) {
    if (!use.free || use.root !== "world") continue;
    // The JSON form of a path is a key without ambiguity: ["a b"] and ["a", "b"] stay separate
    const path = use.path.slice(1).map(String);
    const key = JSON.stringify(path);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(path);
  }
  return out;
};

/**
 * The language of the kernel. A store compiles each new expression one time, without a cache. Most expressions of a
 * store are new objects, for example the literal of each write.
 */
const KERNEL: StoreLanguage = {
  compiler: (ops) => {
    const machine = machineOf(ops);
    return (expr) => prepare(machine, expr);
  },
  context: (read) => context({ world: storeThing(read) }),
  readsOf,
};

/** This function makes an empty store. The options give its reactive semantics and its op registry. */
export const nodeStore = (options: StoreOptions = {}): NodeStore => publicStore(makeState(KERNEL, options.nodeOps ?? defaultOps, options.ops ?? {}));
