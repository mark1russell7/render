import { ref } from "@mark1russell7/coeval";
import { describe, expect, it } from "vitest";
import { copyJson, samplePage, sampleValue } from "../test/fixtures.ts";
import { eventRef, resolveArg, stateRef } from "./args.ts";
import { formatNumber, pageProblems, readPage, readValue, valueProblems } from "./check.ts";
import { PAGE_LIMITS, emptyValue } from "./format.ts";
import { problemText } from "./problem.ts";

type Data = Record<string, unknown> & { value: Record<string, unknown> & { blocks: Record<string, unknown>; actions: unknown[]; state: Record<string, unknown>; bindings: Record<string, unknown> } };

const data = (): Data => copyJson(samplePage()) as unknown as Data;
const pointers = (value: unknown): string[] => pageProblems(value).map((p) => p.pointer);

describe("the form of a page", () => {
  it("reads the sample page and the empty value", () => {
    expect(readPage(samplePage()).tag).toBe("ok");
    expect(readValue(emptyValue()).tag).toBe("ok");
  });

  it("refuses the envelope keys name and own, and other keys", () => {
    const page = { ...data(), name: "home", own: {}, extra: 1 };
    expect(pointers(page)).toEqual(["/name", "/own", "/extra"]);
    expect(pageProblems(page)[1]?.words).toContain("evaluates nothing");
  });

  it("needs each store key with its form", () => {
    const page = data();
    page["id"] = "../x";
    page["version"] = 0;
    page["updated"] = "2026-12-12 10:00";
    page["workspace"] = "";
    page["edition"] = 0;
    expect(pointers(page)).toEqual(["/id", "/version", "/updated", "/workspace", "/edition"]);
    const { workspace: _w, ...missing } = data();
    expect(pointers(missing)).toContain("/workspace");
  });

  it("gives the form problems of a value that is not a stored envelope", () => {
    expect(pointers(null)).toEqual([""]);
    expect(pointers({ type: "page" })).toEqual(["/value"]);
    expect(pointers({ type: "page", value: {}, stray: 1 })).toEqual(["/stray"]);
    expect(pointers({ type: "board", value: {} })).toEqual(["/type"]);
    expect(pointers({ ...data(), type: "board" })).toEqual(["/type"]);
  });

  it("refuses a newer format with one problem, and an older format with the words of the upgrade", () => {
    expect(pageProblems({ ...data(), format: "page/2" })).toEqual([{ pointer: "/format", words: expect.stringContaining("does not know page/2") }]);
    expect(pageProblems({ ...data(), format: "page/0" })[0]?.words).toContain("upgradeFormat");
    expect(pointers({ ...data(), format: "board/1" })).toEqual(["/format"]);
    expect(formatNumber("page/12")).toBe(12);
    expect(formatNumber("page/01")).toBeUndefined();
    expect(formatNumber(3)).toBeUndefined();
  });

  it("needs each key of the value", () => {
    expect(valueProblems({}).map((p) => p.pointer)).toEqual(expect.arrayContaining(["/title", "/layout", "/blocks", "/bindings", "/actions", "/state"]));
    expect(valueProblems([])).toHaveLength(1);
    expect(valueProblems({ ...emptyValue(), title: "x".repeat(PAGE_LIMITS.title + 1) })[0]?.pointer).toBe("/title");
  });
});

describe("the layout", () => {
  it("places each block exactly one time", () => {
    const page = data();
    page.value["layout"] = { column: [{ block: "picker" }, { block: "picker" }, { block: "latency" }, { block: "errors" }] };
    expect(pointers(page)).toEqual(["/value/layout/column/1/block", "/value/blocks/note"]);
  });

  it("refuses an unknown block, a bad node, empty tabs, a tab with no label and a deep tree", () => {
    const page = data();
    page.value["layout"] = { column: [{ block: "none" }, { grid: [] }, { tabs: [] }, { tabs: [{ node: { column: [] } }] }, { row: 1 }, 5] };
    expect(pointers(page)).toEqual(
      expect.arrayContaining([
        "/value/layout/column/0/block",
        "/value/layout/column/1/grid",
        "/value/layout/column/2/tabs",
        "/value/layout/column/3/tabs/0/label",
        "/value/layout/column/4/row",
        "/value/layout/column/5",
      ]),
    );
    let deep: unknown = { column: [] };
    for (let i = 0; i < PAGE_LIMITS.layoutDepth; i++) deep = { column: [deep] };
    expect(valueProblems({ ...emptyValue(), layout: deep })[0]?.words).toContain("depth");
    expect(valueProblems({ ...emptyValue(), layout: { tabs: [7] } })[0]?.pointer).toBe("/layout/tabs/0");
  });
});

describe("the blocks", () => {
  it("checks the fields of a block", () => {
    const page = data();
    page.value.blocks["picker"] = { view: "Table", major: -1, title: 1, note: 2, bind: "none", rows: [], color: "red" };
    expect(pointers(page)).toEqual(
      expect.arrayContaining(["/value/blocks/picker/color", "/value/blocks/picker/view", "/value/blocks/picker/major", "/value/blocks/picker/bind", "/value/blocks/picker/rows", "/value/blocks/picker/title", "/value/blocks/picker/note"]),
    );
    page.value.blocks["picker"] = 3;
    expect(pointers(page)).toContain("/value/blocks/picker");
  });

  it("refuses an envelope in props and rows, and names the escape: page/1 evaluates nothing", () => {
    const page = data();
    page.value.blocks["picker"] = { view: "table.rows", rows: [{ type: "cpu", value: 3 }] };
    page.value.blocks["note"] = { view: "text.note", props: { body: { type: "ref", value: ["world", "user"] } } };
    expect(pointers(page)).toEqual(["/value/blocks/picker/rows/0", "/value/blocks/note/props/body"]);
    expect(pageProblems(page)[0]?.words).toContain('{ "type": "lit", "value": ... }');
  });

  it("reads plain data with the form of an envelope in a literal document", () => {
    const page = data();
    page.value.blocks["picker"] = { view: "table.rows", rows: [{ type: "lit", value: { type: "cpu", value: 3 } }] };
    page.value.blocks["note"] = { view: "text.note", props: { axis: { type: "lit", value: { type: "time", value: 0 } } } };
    page.value.state["axis"] = { schema: { type: "object", required: ["type"] }, initial: { type: "lit", value: { type: "time", value: 0 } } };
    expect(pageProblems(page)).toEqual([]);
    // One literal document can hold all the rows, also rows with the form of a reference or of a literal document.
    page.value.blocks["picker"] = { view: "table.rows", rows: { type: "lit", value: [{ type: "ref", value: ["event"] }, { type: "lit", value: 1 }] } };
    expect(pageProblems(page)).toEqual([]);
  });

  it("checks the keys, the JSON and the depth of a literal document in props and rows", () => {
    const page = data();
    let deep: unknown = 1;
    for (let i = 0; i < PAGE_LIMITS.jsonDepth; i++) deep = [deep];
    page.value.blocks["picker"] = { view: "table.rows", rows: [{ type: "lit", value: 1, name: "x" }, { type: "lit", value: { n: Number.NaN } }] };
    page.value.blocks["note"] = { view: "text.note", props: { type: "lit", value: deep } };
    const problems = pageProblems(page);
    expect(problems.map((p) => p.pointer).slice(0, 2)).toEqual(["/value/blocks/picker/rows/0/name", "/value/blocks/picker/rows/1/value/n"]);
    expect(problems[2]?.words).toContain("depth");
  });

  it("gives the pointer in the stored page for an initial value in a literal document that does not fit", () => {
    const page = data();
    page.value.state["axis"] = { schema: { type: "object", properties: { at: { properties: { value: { type: "number" } } } } }, initial: { at: { type: "lit", value: { type: "time", value: "x" } } } };
    expect(pointers(page)).toEqual(["/value/state/axis/initial/at/value/value"]);
  });

  it("refuses a key that is not safe, and too many blocks", () => {
    const value = copyJson(sampleValue()) as unknown as { blocks: Record<string, unknown> };
    Object.defineProperty(value.blocks, "__proto__", { value: { view: "table.rows" }, enumerable: true });
    expect(valueProblems(value).map((p) => p.pointer)).toContain("/blocks/__proto__");
    const many = emptyValue() as unknown as { blocks: Record<string, unknown>; layout: { column: unknown[] } };
    for (let i = 0; i <= PAGE_LIMITS.blocks; i++) {
      many.blocks[`b${i}`] = { view: "table.rows" };
      many.layout.column.push({ block: `b${i}` });
    }
    expect(valueProblems(many).map((p) => p.words)).toEqual([`expected ${PAGE_LIMITS.blocks} items or less, found ${PAGE_LIMITS.blocks + 1}`]);
  });

  it("checks the condition of a block", () => {
    const page = data();
    page.value.blocks["latency"] = { view: "chart.time-series", showIf: { state: "none" } };
    page.value.blocks["note"] = { view: "text.note", showIf: { bind: "none" } };
    page.value.blocks["errors"] = { view: "table.rows", showIf: { when: "x" } };
    page.value.blocks["picker"] = { view: "table.rows", showIf: { state: "service", bind: "errors" } };
    expect(pointers(page)).toEqual([
      "/value/blocks/picker/showIf",
      "/value/blocks/latency/showIf/state",
      "/value/blocks/errors/showIf",
      "/value/blocks/note/showIf/bind",
    ]);
  });
});

describe("the state fields and the bindings", () => {
  it("checks the schema, the initial value and keep", () => {
    const page = data();
    page.value.state = {
      a: { schema: { type: "number" }, initial: "x" },
      b: { schema: { type: "nope" } },
      c: { initial: 1 },
      d: { schema: true, keep: "disk", extra: 1 },
      e: 1,
      f: { schema: true, initial: { type: "ref", value: ["event"] } },
    };
    expect(pointers(page)).toEqual(
      expect.arrayContaining(["/value/state/a/initial", "/value/state/b/schema/type", "/value/state/c/schema", "/value/state/d/extra", "/value/state/d/keep", "/value/state/e", "/value/state/f/initial"]),
    );
    expect(pointers({ ...data(), value: { ...data().value, state: [] } })).toContain("/value/state");
  });

  it("needs the time budget of each step and a declared field for each $state", () => {
    const page = data();
    page.value.bindings["latency"] = {
      source: { kind: "procedure", name: "metrics.read", args: { service: { $state: "nope" }, list: [{ $state: "service" }, { $state: "gone" }], env: { type: "ref", value: ["self"] } } },
      shape: "time-series",
      map: { points: { fields: { time: "t", value: "v" } } },
      steps: [{ program: {}, limit: 10 }],
    };
    expect(pointers(page)).toEqual([
      "/value/bindings/latency/steps/0/budgetMs",
      "/value/bindings/latency/source/args/service/$state",
      "/value/bindings/latency/source/args/list/1/$state",
      "/value/bindings/latency/source/args/env",
    ]);
  });

  it("gives the problem of a bad binding at its path", () => {
    const page = data();
    page.value.bindings["errors"] = { source: { kind: "procedure", name: "errors.list" }, shape: "nope", map: {} };
    expect(pointers(page)[0]).toMatch(/^\/value\/bindings\/errors/);
    expect(pointers({ ...data(), value: { ...data().value, bindings: 1 } })).toContain("/value/bindings");
  });
});

describe("the actions", () => {
  it("reads the references of a command: the event and the state fields", () => {
    expect(resolveArg({ id: eventRef("row", "id"), at: stateRef("window", "from"), raw: { type: "lit", value: { type: "ref", value: ["x"] } } }, { event: { row: { id: "api" } }, state: { window: { from: 3 } } })).toEqual({
      tag: "ok",
      value: { id: "api", at: 3, raw: { type: "ref", value: ["x"] } },
    });
    expect(resolveArg([1, eventRef(0)], { event: ["a"] })).toEqual({ tag: "ok", value: [1, "a"] });
    expect(resolveArg(eventRef("missing"), { event: {} }).tag).toBe("err");
    expect(resolveArg(stateRef("none"), {}).tag).toBe("err");
    expect(resolveArg(ref("world", "user"), {}).tag).toBe("err");
    expect(resolveArg({ type: "pages.save", value: {} }, {}).tag).toBe("err");
    expect(resolveArg([eventRef("x")], { event: {} }).tag).toBe("err");
    expect(resolveArg({ a: eventRef("x") }, { event: {} }).tag).toBe("err");
  });

  it("checks the form of each action", () => {
    const page = data();
    page.value.actions = [
      { id: "", label: "", icon: 1, current: "yes", on: { block: "none", event: "", at: 1 }, command: {} },
      { id: "pick", label: "Pick", on: 1, command: { set: "none", value: ref("names", "other", "x") } },
      { id: "pick", label: "Again", on: { block: "picker", event: "pick" }, command: { call: { type: "lit", value: {} }, into: "none" } },
      3,
      { id: "x", label: "X", on: { block: "picker", event: "pick" }, command: { call: 5 } },
      { id: "y", label: "Y", on: { block: "picker", event: "pick" }, command: { call: { type: "metrics.read", value: { a: stateRef("none") }, own: {} } } },
      { id: "z", label: "Z", on: { block: "picker", event: "pick" }, command: 1 },
    ];
    expect(pointers(page)).toEqual(
      expect.arrayContaining([
        "/value/actions/0/id",
        "/value/actions/0/label",
        "/value/actions/0/icon",
        "/value/actions/0/current",
        "/value/actions/0/on/at",
        "/value/actions/0/on/block",
        "/value/actions/0/on/event",
        "/value/actions/0/command",
        "/value/actions/1/on",
        "/value/actions/1/command/set",
        "/value/actions/1/command/value/value/1",
        "/value/actions/2/id",
        "/value/actions/2/command/call/type",
        "/value/actions/2/command/into",
        "/value/actions/3",
        "/value/actions/4/command/call",
        "/value/actions/5/command/call/own",
        "/value/actions/5/command/call/value/a/value/2",
        "/value/actions/6/command",
      ]),
    );
  });

  it("refuses a bad reference, a bad literal and deep JSON in an argument", () => {
    const page = data();
    let deep: unknown = 1;
    for (let i = 0; i < PAGE_LIMITS.jsonDepth; i++) deep = [deep];
    page.value.actions = [
      {
        id: "a",
        label: "A",
        on: { block: "picker", event: "pick" },
        command: { call: { type: "metrics.read", value: { a: { type: "ref", value: [] }, b: { type: "ref", value: [{}] }, c: { type: "lit", value: 1, name: "x" }, d: Number.NaN, e: deep } } },
      },
    ];
    const value = page.value as unknown as { actions: [{ command: { call: { value: Record<string, unknown> } } }] };
    value.actions[0].command.call.value["f"] = undefined;
    expect(valueProblems(value).map((p) => p.pointer)).toEqual(
      expect.arrayContaining([
        "/actions/0/command/call/value/a/value",
        "/actions/0/command/call/value/b/value/0",
        "/actions/0/command/call/value/c/name",
        "/actions/0/command/call/value/d",
        "/actions/0/command/call/value/f",
      ]),
    );
    expect(valueProblems(value).some((p) => p.words.includes("depth"))).toBe(true);
  });

  it("refuses more actions than the limit", () => {
    const page = data();
    page.value.actions = Array.from({ length: PAGE_LIMITS.actions + 1 }, (_v, i) => ({ id: `a${i}`, label: "A", on: { block: "picker", event: "pick" }, command: { set: "service" } }));
    expect(pointers(page)).toEqual(["/value/actions"]);
    expect(pointers({ ...data(), value: { ...data().value, actions: {} } })).toContain("/value/actions");
  });

  it("gives the words of a problem with its pointer", () => {
    expect(problemText({ pointer: "/a/b", words: "expected x" })).toBe("/a/b: expected x");
    expect(problemText({ pointer: "", words: "expected x" })).toBe("expected x");
  });
});
