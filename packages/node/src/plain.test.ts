import { app, lit, record, ref, type Expr } from "@mark1russell7/render-dsl";
import * as kernel from "@mark1russell7/render-node";
import { addNode, batch, forkStore, plainStore, readValue, removeNode, setExpr, setValue, type NodeStore } from "@mark1russell7/render-node/plain";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

const IDS = ["a", "b", "c", "d"] as const;

/** Data of a literal, also data with the form of a document, and the values that JSON does not have. */
const data = fc.oneof(
  fc.jsonValue({ maxDepth: 2 }),
  fc.constantFrom<unknown>(undefined, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0),
  fc.constantFrom<unknown>({ type: "ref", value: ["world", "a"] }, { type: "lit", value: 1 }, [{ type: "ref", value: ["world", "a"] }], { deep: { type: "ref", value: ["world", "a"] } }),
);
const literal = data.map(lit);
const name = fc.constantFrom("x", "y", "z", "__proto__", "1");
const referenceTo = (ids: readonly string[]): fc.Arbitrary<Expr> =>
  fc.tuple(fc.constantFrom(...ids), fc.array(fc.constantFrom("x", "y", "__proto__"), { maxLength: 2 })).map(([id, path]) => ref(id, ...path));

/**
 * A write of a node. An expression refers only to the nodes before its own node, because the value of a cycle of records
 * gets two times larger in each round of the cycle. The test of the cycles has its own documents.
 */
const writeOf = (id: (typeof IDS)[number]): fc.Arbitrary<{ readonly op: "write"; readonly id: string; readonly expr: Expr }> => {
  const before = IDS.slice(0, IDS.indexOf(id));
  const leaf = before.length === 0 ? literal : fc.oneof(literal, referenceTo(before));
  const inner = fc.dictionary(name, leaf, { maxKeys: 3 }).map(record);
  const expr = fc.oneof(leaf, fc.dictionary(name, fc.oneof(leaf, inner), { maxKeys: 4 }).map(record));
  return fc.record({ op: fc.constant("write" as const), id: fc.constant(id), expr });
};

/** Each node of a store: its value, its reads and its readers. */
const shown = (store: NodeStore): unknown =>
  Array.from(store.nodes.values(), (n) => [n.id, n.value, n.reads, [...n.seats].toSorted()]).toSorted((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1));

/** The message of the error that a function throws, or `undefined`. */
const thrown = (fn: () => unknown): string | undefined => {
  try {
    fn();
    return undefined;
  } catch (error) {
    return (error as Error).message;
  }
};

describe("the store of plain data", () => {
  it("gives the same values, reads and epochs as the kernel after random writes", async () => {
    const step = fc.oneof(
      { weight: 5, arbitrary: fc.constantFrom(...IDS).chain(writeOf) },
      { weight: 1, arbitrary: fc.record({ op: fc.constant("remove" as const), id: fc.constantFrom(...IDS), expr: literal }) },
    );
    await fc.assert(
      fc.property(fc.array(step, { maxLength: 12 }), (steps) => {
        const stores = [plainStore(), kernel.nodeStore()] as const;
        for (const { op, id, expr } of steps) {
          for (const store of stores) {
            if (op === "remove") removeNode(store, id);
            else if (store.nodes.has(id)) setExpr(store, id, expr);
            else addNode(store, expr, id);
          }
          expect(shown(stores[0])).toEqual(shown(stores[1]));
          expect(stores[0].epochStats).toEqual(stores[1].epochStats);
        }
      }),
      { numRuns: 300 },
    );
  });

  it("gives a cycle of references the same end as the kernel", () => {
    const [plain, full] = [plainStore(), kernel.nodeStore()].map((store) => {
      addNode(store, ref("b"), "a");
      addNode(store, ref("a"), "b");
      addNode(store, record({ self: ref("c", "none"), a: ref("a") }), "c");
      setValue(store, "a", 1);
      setExpr(store, "a", ref("b"));
      return { nodes: shown(store), stats: store.epochStats };
    });
    expect(plain).toEqual(full);
    expect(plain?.stats?.cyclic).toEqual(new Set(["a", "b"]));
  });

  it("reads a record of references again when one of them changes", () => {
    const store = plainStore();
    addNode(store, lit(1), "a");
    addNode(store, record({ a: ref("a"), gone: ref("gone") }), "both");
    expect(readValue(store, "both")).toEqual({ tag: "some", value: { a: 1 } });
    batch(store, () => {
      setValue(store, "a", 2);
      addNode(store, lit(3), "gone");
    });
    expect(readValue(store, "both")).toEqual({ tag: "some", value: { a: 2, gone: 3 } });
  });

  it("keeps its language in a copy", () => {
    const store = plainStore();
    addNode(store, lit(1), "a");
    addNode(store, ref("a"), "b");
    const copy = forkStore(store);
    setValue(copy, "a", 2);
    expect([readValue(store, "b"), readValue(copy, "b")]).toEqual([{ tag: "some", value: 1 }, { tag: "some", value: 2 }]);
    expect(thrown(() => addNode(copy, app("+", lit(1), lit(2)), "sum"))).toMatch(/use nodeStore/);
  });

  it("refuses each document that needs an evaluator, and it adds no node for it", () => {
    const bad: readonly unknown[] = [
      app("+", lit(1), lit(2)),
      app("if", lit(true), lit(1)),
      { type: "ref", value: ["names", "x"] },
      { type: "ref", value: ["world"] },
      { type: "ref", value: ["world", 1] },
      { type: "record", value: { x: app("+", lit(1), lit(2)) } },
      { type: "lit", value: 1, name: "n" },
      { type: "ref", value: ["world", "a"], own: {} },
      7,
    ];
    for (const doc of bad) {
      const store = plainStore();
      expect(thrown(() => addNode(store, doc as Expr, "x"))).toMatch(/^the plain store evaluates only lit, ref and record documents, and it got .+: use nodeStore$/);
      expect(store.nodes.size).toBe(0);
    }
  });
});
