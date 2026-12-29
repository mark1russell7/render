import { docEquals } from "@mark1russell7/coeval";
import { conflictOf, decide, firstChanges, replayAt, type VersionStep } from "@mark1russell7/coeval/versions";
import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { attackFixture, copyJson, samplePage, sampleValue } from "../test/fixtures.ts";
import { BLOCK_FIELDS, CHANGE_OPS, applyChanges, changeProblems, changeText, diffValues, isPageChange, nextStored, nodeAt, pageAlgebra, placeOf, type PageChange } from "./changes.ts";
import { STORE_KEYS, emptyValue, type Block, type LayoutNode, type PageAction, type PageValue } from "./format.ts";

const RUNS = { seed: seedOf("render-page/changes"), numRuns: 150 };

const BLOCK_KEYS = ["a", "b", "c", "d", "e", "f"];
const VIEWS = ["table.rows", "chart.time-series", "text.note"];

/** This function builds a layout of the keys from a list of picks. Each key gets exactly one place. */
function layoutOf(keys: readonly string[], picks: readonly number[]): LayoutNode {
  let at = 0;
  const next = (): number => picks[at++ % picks.length] ?? 0;
  const node = (part: readonly string[], depth: number): LayoutNode => {
    if (part.length === 1 && next() % 2 === 0) return { block: part[0] as string };
    if (depth >= 4) return { column: part.map((block) => ({ block })) };
    const groups: string[][] = [];
    for (const key of part) {
      if (groups.length === 0 || next() % 3 === 0) groups.push([]);
      (groups[groups.length - 1] as string[]).push(key);
    }
    const children = groups.map((g) => node(g, depth + 1));
    const kind = next() % 3;
    if (kind === 2 && children.length > 0) return { tabs: children.map((c, i) => ({ label: `Tab ${i + 1}`, node: c })) };
    return kind === 0 ? { row: children } : { column: children };
  };
  return node(keys, 1);
}

const arbProps = fc.dictionary(fc.constantFrom("label", "size", "color"), fc.oneof(fc.string({ maxLength: 6 }), fc.integer(), fc.boolean()), { maxKeys: 2 });

/** Page values that pass the check: blocks in a layout, state fields, bindings and actions. */
const arbValue: fc.Arbitrary<PageValue> = fc
  .record({
    title: fc.string({ maxLength: 12 }),
    keys: fc.shuffledSubarray(BLOCK_KEYS),
    views: fc.array(fc.constantFrom(...VIEWS), { minLength: 6, maxLength: 6 }),
    props: fc.array(fc.option(arbProps, { nil: undefined }), { minLength: 6, maxLength: 6 }),
    titles: fc.array(fc.option(fc.string({ maxLength: 6 }), { nil: undefined }), { minLength: 6, maxLength: 6 }),
    binds: fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }),
    state: fc.shuffledSubarray(["s1", "s2", "s3"]),
    bindings: fc.shuffledSubarray(["b1", "b2"]),
    limit: fc.integer({ min: 1, max: 9 }),
    actions: fc.shuffledSubarray(["x1", "x2", "x3", "x4"]),
    labels: fc.array(fc.constantFrom("Go", "Load", "Pick"), { minLength: 4, maxLength: 4 }),
    picks: fc.array(fc.nat({ max: 99 }), { minLength: 1, maxLength: 24 }),
  })
  .map((r): PageValue => {
    const blocks: Record<string, Block> = {};
    r.keys.forEach((key, i) => {
      const bind = r.binds[i] ? r.bindings[0] : undefined;
      blocks[key] = {
        view: r.views[i] as string,
        ...(r.props[i] === undefined ? {} : { props: r.props[i] }),
        ...(r.titles[i] === undefined ? {} : { title: r.titles[i] }),
        ...(bind === undefined ? {} : { bind }),
        ...(r.state[0] !== undefined && !r.binds[i] && i % 2 === 0 ? { showIf: { state: r.state[0] } } : {}),
      };
    });
    const bindings = Object.fromEntries(
      r.bindings.map((key) => [key, { source: { kind: "procedure", name: `${key}.read` }, shape: "table", map: { rows: { fields: {} } }, steps: [{ program: { take: r.limit }, limit: r.limit, budgetMs: 20 }] }]),
    );
    const state = Object.fromEntries(r.state.map((key, i) => [key, i === 0 ? { schema: true } : { schema: { type: "number" }, initial: i, keep: "link" as const }]));
    const first = r.keys[0];
    const actions: PageAction[] =
      first === undefined
        ? []
        : r.actions.map((id, i) => ({
            id,
            label: r.labels[i] as string,
            on: { block: first, event: "pick" },
            command: r.state[0] !== undefined && i % 2 === 0 ? { set: r.state[0] } : { call: { type: "metrics.read", value: { n: i } } },
          }));
    return { title: r.title, layout: layoutOf(r.keys, r.picks), blocks, bindings, actions, state };
  });

describe("the typed changes", () => {
  it("makes only pages that pass the check (the generator of the properties)", async () => {
    await fc.assert(
      fc.property(arbValue, (value) => {
        expect(pageAlgebra.read(value)).toEqual({ tag: "ok", value });
      }),
      RUNS,
    );
  });

  it("applies the diff of two pages to the first page and gives the second (property)", async () => {
    await fc.assert(
      fc.property(arbValue, arbValue, (a, b) => {
        const changes = diffValues(a, b);
        const result = applyChanges(a, changes);
        expect(result.tag).toBe("ok");
        expect(result.tag === "ok" && docEquals(result.value, b)).toBe(true);
        expect(result.tag === "ok" ? result.value.actions.map((x) => x.id) : []).toEqual(b.actions.map((x) => x.id));
      }),
      RUNS,
    );
  });

  it("gives no change from a page to the same page (property)", async () => {
    await fc.assert(
      fc.property(arbValue, (a) => {
        expect(diffValues(a, copyJson(a))).toEqual([]);
      }),
      RUNS,
    );
  });

  it("gives only changes that pass the form check and name no store key (property)", async () => {
    await fc.assert(
      fc.property(arbValue, arbValue, (a, b) => {
        for (const change of diffValues(a, b)) {
          expect(isPageChange(change)).toBe(true);
          // The key id of action.remove is the id of an action. Each other store key is absent from each change.
          for (const key of STORE_KEYS.filter((k) => k !== "id")) expect(Object.hasOwn(change, key)).toBe(false);
          expect(changeText(change, a).length).toBeGreaterThan(0);
        }
      }),
      RUNS,
    );
  });

  it("does not change the source page", () => {
    const value = sampleValue();
    const before = copyJson(value);
    expect(applyChanges(value, [{ op: "block.remove", key: "latency" }, { op: "title.set", title: "x" }]).tag).toBe("ok");
    expect(value).toEqual(before);
  });
});

describe("the changes of the layout", () => {
  it("adds a block at a place, moves it, and removes it with its place", () => {
    const value = sampleValue();
    const added = applyChanges(value, [{ op: "block.add", key: "more", block: { view: "text.note", props: { body: "x" } }, place: { parent: [0], index: 1 } }]);
    expect(added.tag === "ok" && nodeAt(added.value.layout, [0, 1])).toEqual({ block: "more" });
    if (added.tag !== "ok") return;
    const moved = applyChanges(added.value, [{ op: "block.move", key: "more", place: { parent: [], index: 0 } }]);
    expect(moved.tag === "ok" && placeOf(moved.value.layout, "more")).toEqual([0]);
    const removed = applyChanges(added.value, [{ op: "block.remove", key: "more" }]);
    expect(removed.tag === "ok" && docEquals(removed.value, value)).toBe(true);
  });

  it("puts an empty column in place of a removed block of a tab or of the root", () => {
    const value = sampleValue();
    const tab = applyChanges(value, [{ op: "block.remove", key: "errors" }]);
    expect(tab.tag === "ok" && nodeAt(tab.value.layout, [1, 0])).toEqual({ column: [] });
    const single: PageValue = { ...emptyValue(), layout: { block: "a" }, blocks: { a: { view: "table.rows" } } };
    const root = applyChanges(single, [{ op: "block.remove", key: "a" }]);
    expect(root.tag === "ok" && root.value.layout).toEqual({ column: [] });
  });

  it("adds a block with no place when a later change places it", () => {
    const value = sampleValue();
    expect(applyChanges(value, [{ op: "block.add", key: "more", block: { view: "table.rows" } }]).tag).toBe("err");
    const later = applyChanges(value, [
      { op: "block.add", key: "more", block: { view: "table.rows" } },
      { op: "layout.set", layout: { column: [value.layout, { block: "more" }] } },
    ]);
    expect(later.tag).toBe("ok");
  });

  it("refuses a place that is not a row or a column, or past the end", () => {
    const value = sampleValue();
    const add = (place: { parent: number[]; index: number }): PageChange => ({ op: "block.add", key: "more", block: { view: "table.rows" }, place });
    expect(applyChanges(value, [add({ parent: [1], index: 0 })])).toEqual({ tag: "err", error: [{ pointer: "/0", words: expect.stringContaining("is not a row or a column") }] });
    expect(applyChanges(value, [add({ parent: [9], index: 0 })])).toEqual({ tag: "err", error: [{ pointer: "/0", words: expect.stringContaining("has no node") }] });
    expect(applyChanges(value, [add({ parent: [0], index: 3 })])).toEqual({ tag: "err", error: [{ pointer: "/0", words: expect.stringContaining("after the end") }] });
    expect(applyChanges(value, [{ op: "block.move", key: "latency", place: { parent: [1], index: 0 } }]).tag).toBe("err");
    expect(nodeAt(value.layout, [0, 0, 0])).toBeUndefined();
    expect(placeOf(value.layout, "none")).toBeUndefined();
  });
});

describe("a layout.set with a layout that is not a layout", () => {
  // A list with a hole and no item. JSON cannot hold it, but a list that code builds can.
  const listWithHole = (): unknown[] => {
    const list: unknown[] = [];
    list.length = 1;
    return list;
  };

  const BAD_LAYOUTS: readonly unknown[] = [{}, null, [], "row", 3, { row: null }, { column: {} }, { tabs: [] }, { tabs: [{}] }, { tabs: [{ label: "A", node: null }] }, { block: 5 }, { row: [], column: [] }, { row: listWithHole() }, { column: listWithHole() }, { tabs: listWithHole() }];

  it("gives the problems of the layout and not a throw (the failure of the review)", () => {
    const value = sampleValue();
    for (const layout of BAD_LAYOUTS) {
      const change = { op: "layout.set", layout };
      expect(changeProblems(change, 3).length).toBeGreaterThan(0);
      expect(changeProblems(change, 3).every((p) => p.pointer.startsWith("/3/layout"))).toBe(true);
      expect(isPageChange(change)).toBe(false);
      const result = applyChanges(value, [change as PageChange, { op: "block.remove", key: "latency" }]);
      expect(result).toEqual({ tag: "err", error: expect.arrayContaining([{ pointer: expect.stringMatching(/^\/0\/layout/), words: expect.any(String) }]) });
      const added = applyChanges(value, [change as PageChange, { op: "block.add", key: "more", block: { view: "table.rows" }, place: { parent: [], index: 0 } }]);
      expect(added.tag).toBe("err");
    }
  });

  it("gives the same words for a layout of a page and for a layout of a change", () => {
    expect(changeProblems({ op: "layout.set", layout: { row: null } }, 0)).toEqual([{ pointer: "/0/layout/row", words: "expected a list of layout nodes" }]);
    expect(changeProblems({ op: "layout.set", layout: { tabs: [] } }, 0)).toEqual([{ pointer: "/0/layout/tabs", words: "expected a list of one tab or more" }]);
  });

  it("refuses a layout that is deeper than the limit, and accepts a layout that has a key of another block", () => {
    let deep: unknown = { block: "a" };
    for (let i = 0; i < 20; i++) deep = { column: [deep] };
    expect(changeProblems({ op: "layout.set", layout: deep }, 0).length).toBeGreaterThan(0);
    // The check of the page after the changes finds a key that names no block.
    const change: PageChange = { op: "layout.set", layout: { block: "nothing" } };
    expect(isPageChange(change)).toBe(true);
    expect(applyChanges(sampleValue(), [change]).tag).toBe("err");
  });

  it("refuses a place in a layout that is not a record, with no throw", () => {
    const broken = { ...sampleValue(), layout: null } as unknown as PageValue;
    const add: PageChange = { op: "block.add", key: "more", block: { view: "table.rows" }, place: { parent: [], index: 0 } };
    expect(applyChanges(broken, [add]).tag).toBe("err");
  });
});

/** Layouts that are near the form: a node of each kind, with bad parts and bad kinds among the good ones. */
const arbLayoutish: fc.Arbitrary<unknown> = fc.letrec((tie) => ({
  node: fc.oneof(
    { depthSize: "small", withCrossShrink: true },
    fc.constantFrom(...BLOCK_KEYS, "nothing").map((block) => ({ block })),
    fc.array(tie("node"), { maxLength: 3 }).map((row) => ({ row })),
    fc.array(tie("node"), { maxLength: 3 }).map((column) => ({ column })),
    fc.array(fc.record({ label: fc.constantFrom("A", "B"), node: tie("node") }), { maxLength: 3 }).map((tabs) => ({ tabs })),
    fc.constantFrom<unknown>({}, null, [], { row: null }, { tabs: [] }, { tabs: [{}] }, { block: 5 }, { row: [], column: [] }),
    fc.jsonValue(),
  ),
})).node;

const arbPlace = fc.record({ parent: fc.array(fc.nat({ max: 3 }), { maxLength: 3 }), index: fc.nat({ max: 4 }) });
const arbKey = fc.constantFrom(...BLOCK_KEYS, "latency", "picker", "__proto__");
const arbRecord = fc.dictionary(fc.constantFrom("view", "label", "id", "source", "shape"), fc.jsonValue(), { maxKeys: 3 });

/** Changes of each kind. The form is often right and the inner parts are often wrong. */
const arbChange: fc.Arbitrary<unknown> = fc.oneof(
  fc.record({ op: fc.constant("title.set"), title: fc.string({ maxLength: 8 }) }),
  fc.record({ op: fc.constant("layout.set"), layout: arbLayoutish }),
  fc.record({ op: fc.constant("block.add"), key: arbKey, block: arbRecord }),
  fc.record({ op: fc.constant("block.add"), key: arbKey, block: arbRecord, place: arbPlace }),
  fc.record({ op: fc.constant("block.remove"), key: arbKey }),
  fc.record({ op: fc.constant("block.move"), key: arbKey, place: arbPlace }),
  fc.record({ op: fc.constant("block.set"), key: arbKey, field: fc.constantFrom(...BLOCK_FIELDS), value: fc.option(fc.jsonValue(), { nil: undefined }) }),
  fc.record({ op: fc.constant("binding.set"), key: fc.constantFrom("b1", "__proto__"), binding: arbRecord }),
  fc.record({ op: fc.constant("binding.remove"), key: fc.constantFrom("b1", "b2") }),
  fc.record({ op: fc.constant("action.set"), action: arbRecord }),
  fc.record({ op: fc.constant("action.remove"), id: fc.constantFrom("x1", "x2", "load") }),
  fc.record({ op: fc.constant("action.order"), ids: fc.array(fc.constantFrom("x1", "x2", "x3", "load", "pick"), { maxLength: 4 }) }),
  fc.record({ op: fc.constant("state.set"), key: fc.constantFrom("s1", "__proto__"), field: arbRecord }),
  fc.record({ op: fc.constant("state.remove"), key: fc.constantFrom("s1", "s2") }),
  fc.jsonValue(),
);

describe("applyChanges never throws for changes that pass the form check (property)", () => {
  it("gives ok or err for each list of changes that changeProblems accepts", async () => {
    await fc.assert(
      fc.property(arbValue, fc.array(arbChange, { maxLength: 6 }), (value, list) => {
        fc.pre(list.every((change, i) => changeProblems(change, i).length === 0));
        const before = copyJson(value);
        const result = applyChanges(value, list as PageChange[]);
        expect(result.tag === "ok" || result.tag === "err").toBe(true);
        expect(value).toEqual(before);
        // An `ok` page passes the check, and an `err` has one problem or more.
        const holds = result.tag === "ok" ? pageAlgebra.read(result.value).tag === "ok" : result.error.length > 0;
        expect(holds).toBe(true);
      }),
      { ...RUNS, numRuns: 400, maxSkipsPerRun: 20000 },
    );
  });

  it("finds a list that changes the layout and then removes or adds a block (the sample of the failure)", async () => {
    await fc.assert(
      fc.property(arbValue, arbLayoutish, arbKey, arbPlace, (value, layout, key, place) => {
        const set: unknown = { op: "layout.set", layout };
        fc.pre(isPageChange(set));
        for (const next of [{ op: "block.remove", key }, { op: "block.move", key, place }, { op: "block.add", key: "zz", block: { view: "table.rows" }, place }] as PageChange[]) {
          expect(["ok", "err"]).toContain(applyChanges(value, [set as PageChange, next]).tag);
        }
      }),
      { ...RUNS, numRuns: 300, maxSkipsPerRun: 20000 },
    );
  });
});

describe("the other changes", () => {
  it("sets and removes the fields of a block", () => {
    const value = sampleValue();
    const set = applyChanges(value, [
      { op: "block.set", key: "picker", field: "note", value: "A note." },
      { op: "block.set", key: "picker", field: "title" },
    ]);
    expect(set.tag === "ok" && set.value.blocks["picker"]).toEqual({ view: "table.rows", rows: { rows: [{ id: "api" }, { id: "web" }] }, note: "A note." });
  });

  it("sets, removes and orders the actions", () => {
    const value = sampleValue();
    const pick = value.actions[0] as PageAction;
    const result = applyChanges(value, [
      { op: "action.set", action: { ...pick, label: "Pick one" } },
      { op: "action.set", action: { ...pick, id: "again" } },
      { op: "action.order", ids: ["again", "load", "pick"] },
      { op: "action.remove", id: "load" },
    ]);
    expect(result.tag === "ok" && result.value.actions.map((a) => `${a.id}:${a.label}`)).toEqual(["again:Pick the service", "pick:Pick one"]);
    expect(applyChanges(value, [{ op: "action.order", ids: ["pick"] }]).tag).toBe("err");
    expect(applyChanges(value, [{ op: "action.order", ids: ["pick", "pick"] }]).tag).toBe("err");
  });

  it("gives the change that does not fit, with its index", () => {
    const value = sampleValue();
    const cases: [PageChange, string][] = [
      [{ op: "block.add", key: "picker", block: { view: "table.rows" } }, "has a block picker"],
      [{ op: "block.remove", key: "none" }, "has no block none"],
      [{ op: "block.move", key: "none", place: { parent: [], index: 0 } }, "has no block none"],
      [{ op: "block.set", key: "none", field: "title", value: "x" }, "has no block none"],
      [{ op: "binding.remove", key: "none" }, "has no binding none"],
      [{ op: "action.remove", id: "none" }, "has no action none"],
      [{ op: "state.remove", key: "none" }, "has no state field none"],
    ];
    for (const [change, words] of cases) {
      expect(applyChanges(value, [{ op: "title.set", title: "x" }, change])).toEqual({ tag: "err", error: [{ pointer: "/1", words: expect.stringContaining(words) }] });
    }
  });

  it("checks the page after the whole list", () => {
    const value = sampleValue();
    const result = applyChanges(value, [{ op: "state.remove", key: "service" }]);
    expect(result.tag === "err" && result.error.map((p) => p.pointer)).toEqual(["/bindings/latency/source/args/service/$state", "/blocks/latency/showIf/state", "/actions/0/command/set", "/actions/1/command/call/value/service/value/2"]);
  });

  it("gives the words of each kind of change", () => {
    const value = sampleValue();
    const pick = value.actions[0] as PageAction;
    const words = [
      changeText({ op: "title.set", title: "T" }, value),
      changeText({ op: "layout.set", layout: { column: [] } }, value),
      changeText({ op: "block.add", key: "k", block: { view: "text.note" } }, value),
      changeText({ op: "block.remove", key: "k" }, value),
      changeText({ op: "block.move", key: "k", place: { parent: [], index: 0 } }, value),
      changeText({ op: "block.set", key: "k", field: "title", value: "x" }, value),
      changeText({ op: "block.set", key: "k", field: "title" }, value),
      changeText({ op: "binding.set", key: "latency", binding: value.bindings["latency"] as never }, value),
      changeText({ op: "binding.set", key: "new", binding: value.bindings["latency"] as never }, value),
      changeText({ op: "binding.remove", key: "latency" }, value),
      changeText({ op: "action.set", action: pick }, value),
      changeText({ op: "action.set", action: { ...pick, id: "new" } }, value),
      changeText({ op: "action.remove", id: "pick" }, value),
      changeText({ op: "action.order", ids: ["load", "pick"] }, value),
      changeText({ op: "state.set", key: "service", field: { schema: true } }, value),
      changeText({ op: "state.set", key: "new", field: { schema: true } }, value),
      changeText({ op: "state.remove", key: "service" }, value),
    ];
    expect(words).toEqual([
      'set the title to "T"',
      "set the layout",
      "add the block k (text.note)",
      "remove the block k",
      "move the block k",
      "set the title of the block k",
      "remove the title of the block k",
      "change the binding latency",
      "add the binding new",
      "remove the binding latency",
      "change the action pick (Pick the service)",
      "add the action new (Pick the service)",
      "remove the action pick",
      "put the actions in the order load, pick",
      "change the state field service",
      "add the state field new",
      "remove the state field service",
    ]);
    expect(CHANGE_OPS).toHaveLength(13);
  });
});

describe("the form of a change", () => {
  it("refuses each change of the attack fixture that names a store key", () => {
    for (const { change } of attackFixture().changes) {
      expect(isPageChange(change)).toBe(false);
      expect(applyChanges(sampleValue(), [change as unknown as PageChange]).tag).toBe("err");
    }
  });

  it("gives the problems of a change form", () => {
    expect(changeProblems(1, 0)[0]?.pointer).toBe("/0");
    expect(changeProblems({ op: "x" }, 2)[0]?.pointer).toBe("/2/op");
    expect(changeProblems({ op: "title.set" }, 0).map((p) => p.pointer)).toEqual(["/0/title", "/0/title"]);
    expect(changeProblems({ op: "block.remove", key: 1 }, 0).map((p) => p.pointer)).toEqual(["/0/key"]);
    expect(changeProblems({ op: "action.order", ids: [1] }, 0).map((p) => p.pointer)).toEqual(["/0/ids"]);
    expect(changeProblems({ op: "block.move", key: "a", place: { parent: [-1], index: 0 } }, 0).map((p) => p.pointer)).toEqual(["/0/place"]);
    expect(changeProblems({ op: "block.add", key: "a", block: 1 }, 0).map((p) => p.pointer)).toEqual(["/0/block"]);
    expect(changeProblems({ op: "block.set", key: "a", field: "view", value: "x" }, 0)).toEqual([]);
  });
});

describe("the versions of a page", () => {
  /** This function gives the version steps of a chain of values: version 1 from the empty value, then each diff. */
  const stepsOf = (values: readonly PageValue[]): VersionStep<PageChange>[] =>
    values.map((value, i) => ({ version: i + 1, changes: i === 0 ? firstChanges(pageAlgebra, value) : diffValues(values[i - 1] as PageValue, value) }));

  it("gives version n as the replay of versions 1 to n (property)", async () => {
    await fc.assert(
      fc.property(fc.array(arbValue, { minLength: 1, maxLength: 5 }), (values) => {
        const steps = stepsOf(values);
        values.forEach((value, i) => {
          const replay = replayAt(pageAlgebra, steps.toReversed(), i + 1);
          expect(replay.tag === "ok" && docEquals(replay.value, value)).toBe(true);
        });
      }),
      RUNS,
    );
  });

  it("gives the same page from a snapshot at version k and the changes after it (property)", async () => {
    await fc.assert(
      fc.property(fc.array(arbValue, { minLength: 2, maxLength: 5 }), fc.nat(), (values, pick) => {
        const steps = stepsOf(values);
        const k = 1 + (pick % (values.length - 1));
        const snapshot = replayAt(pageAlgebra, steps, k);
        if (snapshot.tag !== "ok") throw new Error("no snapshot");
        const rest = steps.slice(k).flatMap((s) => s.changes);
        const fromSnapshot = applyChanges(snapshot.value, rest);
        expect(fromSnapshot.tag === "ok" && docEquals(fromSnapshot.value, values[values.length - 1])).toBe(true);
      }),
      RUNS,
    );
  });

  it("makes the next stored version and keeps each store key", () => {
    const page = { ...samplePage(), edition: 2 };
    const next = nextStored(page, [{ op: "title.set", title: "New" }], "2026-12-12T01:00:00Z");
    expect(next.tag === "ok" && next.value).toEqual({ ...page, version: 2, updated: "2026-12-12T01:00:00Z", value: { ...page.value, title: "New" } });
    expect(nextStored(page, [{ op: "title.set", title: page.value.title }], "2026-12-12T01:00:00Z")).toEqual({ tag: "ok", value: page });
    expect(nextStored(page, [], "noon").tag).toBe("err");
    expect(nextStored(page, [{ op: "block.remove", key: "none" }], "2026-12-12T01:00:00Z").tag).toBe("err");
  });

  it("decides a proposal against the head page with the conflict rule of coeval", () => {
    const base = sampleValue();
    const proposal = { base: 1, changes: [{ op: "title.set", title: "Kept" }, { op: "block.remove", key: "note" }] as PageChange[] };
    expect(conflictOf(1, 2)).toEqual({ code: "CONFLICT", read: 1, head: 2 });
    const decided = decide(pageAlgebra, { version: 1, doc: base }, proposal, [0]);
    expect(decided.tag === "ok" && decided.value.doc.title).toBe("Kept");
    expect(decided.tag === "ok" && Object.keys(decided.value.doc.blocks)).toContain("note");
  });
});
