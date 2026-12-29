import { seedOf } from "@mark1russell7/rigor-generators";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import { context, propagation, ROOT_CONTEXT, trace, type Meter } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CATALOG, FIELD, filterValue, PROCEDURES, searchItems } from "../../test/fixtures.ts";
import { FakeDocument } from "../../test/dom.ts";
import { DARK, LIGHT } from "../../test/themes.ts";
import type { PageValue } from "../format.ts";
import { ACTION_SPAN, ATTR_BINDING_ID, BINDING_SPAN } from "./action-telemetry.ts";
import { ATTR_BLOCK_ID, MOUNT_SPAN, UPDATE_SPAN } from "./block-telemetry.ts";
import type { MountInput } from "./contract.ts";
import { ATTR_NODE_ID, nodeContext, nodeId, nodeIdOf } from "./node-context.ts";
import { nodeLogger, nodeTelemetry } from "./node-telemetry.ts";
import { mountPage } from "./page.ts";
import { LOAD_SPAN } from "./telemetry.ts";

describe("the context of a node", () => {
  it("holds the id of the innermost node, and a context outside a node holds none", async () => {
    await fc.assert(
      fc.property(fc.array(fc.string({ minLength: 1, maxLength: 64 }), { minLength: 1, maxLength: 5 }), (keys) => {
        const all = keys.reduce((from, key) => nodeContext(nodeId("page", key), from), ROOT_CONTEXT);
        expect(nodeIdOf(all)).toBe(`page/${keys.at(-1)}`);
        expect(nodeIdOf(ROOT_CONTEXT)).toBeUndefined();
      }),
      { seed: seedOf("render-page: node context"), numRuns: 50 },
    );
  });

  it("does not put the id in the baggage, so no request carries it", () => {
    expect(propagation.getBaggage(nodeContext("page/b", ROOT_CONTEXT))?.getAllEntries() ?? []).toEqual([]);
  });

  it("takes an id of 1024 characters", () => {
    expect(nodeIdOf(nodeContext("p".repeat(1024), ROOT_CONTEXT))).toHaveLength(1024);
  });
});

describe.each([
  ["with a context manager", true],
  ["with no context manager", false],
])("the records of a node, %s", (_, managed) => {
  let capture: OwnSdkTelemetryCapture;
  let unregister: () => void;
  beforeEach(() => {
    if (managed) context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
    capture = captureTelemetry();
    unregister = capture.register();
  });
  afterEach(async () => {
    unregister();
    context.disable();
    await capture.shutdown();
  });

  it("gives each span of a component the id, in the context of the caller", async () => {
    const { tracer } = nodeTelemetry("page/b", { tracer: trace.getTracer("test") });
    const outer = trace.getTracer("test").startSpan("outer");
    const from = trace.setSpan(ROOT_CONTEXT, outer);
    tracer?.startSpan("plain", { attributes: { a: 1 } }, from).end();
    const results = [
      tracer?.startActiveSpan("one", (span) => (span.end(), 1)),
      tracer?.startActiveSpan("two", { attributes: { a: 2 } }, (span) => (span.end(), 2)),
      tracer?.startActiveSpan("three", { attributes: { a: 3 } }, from, (span) => (span.end(), 3)),
    ];
    outer.end();
    expect(results).toEqual([1, 2, 3]);
    const parent = outer.spanContext().spanId;
    expect((await capture.spans()).map((s) => [s.name, s.attributes, s.parentSpanContext?.spanId])).toEqual([
      ["plain", { a: 1, [ATTR_NODE_ID]: "page/b" }, parent],
      ["one", { [ATTR_NODE_ID]: "page/b" }, undefined],
      ["two", { a: 2, [ATTR_NODE_ID]: "page/b" }, undefined],
      ["three", { a: 3, [ATTR_NODE_ID]: "page/b" }, parent],
      ["outer", {}, undefined],
    ]);
  });

  it("gives each measurement of a component the context of the node, and no id as an attribute", () => {
    const seen: unknown[][] = [];
    const instrument = (kind: string) => (name: string) => {
      const keep = (value: number, attributes: unknown, from: Parameters<typeof nodeIdOf>[0]): void => void seen.push([kind, name, value, attributes, nodeIdOf(from)]);
      return { add: keep, record: keep };
    };
    const observable = {};
    const calls: unknown[] = [];
    const host = {
      createCounter: instrument("counter"),
      createUpDownCounter: instrument("updowncounter"),
      createGauge: instrument("gauge"),
      createHistogram: instrument("histogram"),
      createObservableGauge: (...args: unknown[]) => (calls.push(["gauge", ...args]), observable),
      createObservableCounter: (...args: unknown[]) => (calls.push(["counter", ...args]), observable),
      createObservableUpDownCounter: (...args: unknown[]) => (calls.push(["updowncounter", ...args]), observable),
      addBatchObservableCallback: (...args: unknown[]) => void calls.push(["add", ...args]),
      removeBatchObservableCallback: (...args: unknown[]) => void calls.push(["remove", ...args]),
    } as unknown as Meter;
    const meter = nodeTelemetry("page/b", { meter: host }).meter!;
    meter.createCounter("c").add(1, { a: 1 });
    meter.createUpDownCounter("u").add(-1);
    meter.createGauge("g").record(2, {}, nodeContext("page/other", ROOT_CONTEXT));
    meter.createHistogram("h").record(3);
    expect(seen).toEqual([
      ["counter", "c", 1, { a: 1 }, "page/b"],
      ["updowncounter", "u", -1, undefined, "page/b"],
      ["gauge", "g", 2, {}, "page/b"],
      ["histogram", "h", 3, undefined, "page/b"],
    ]);
    // An observable instrument goes to the meter of the host as it is.
    const each = (): void => undefined;
    expect([meter.createObservableGauge("og", { unit: "s" }), meter.createObservableCounter("oc"), meter.createObservableUpDownCounter("ou")]).toEqual([observable, observable, observable]);
    meter.addBatchObservableCallback(each, []);
    meter.removeBatchObservableCallback(each, []);
    expect(calls).toEqual([["gauge", "og", { unit: "s" }], ["counter", "oc", undefined], ["updowncounter", "ou", undefined], ["add", each, []], ["remove", each, []]]);
  });

  it("gives a component no tracer and no meter that the host does not give", () => {
    expect(nodeTelemetry("page/b", {})).toEqual({});
  });

  it("runs the logger of the host in the context of the node, with the id as an attribute", () => {
    const seen: unknown[][] = [];
    nodeLogger("page/b", { warn: (...args) => void seen.push([...args, nodeIdOf()]) }).warn("w", { a: "1" });
    expect(seen).toEqual([["w", { a: "1", [ATTR_NODE_ID]: "page/b" }, managed ? "page/b" : undefined]]);
  });

  /** This function mounts the filter page and gives the input of each component by its node. */
  const mounted = async (id?: string, value: PageValue = filterValue(), problems: unknown[] = []) => {
    const inputs = new Map<string, MountInput>();
    const mount = (_root: ShadowRoot, input: MountInput) => {
      inputs.set(input.node ?? "", input);
      return { update: () => undefined, unmount: () => undefined };
    };
    const made = mountPage(new FakeDocument().body as unknown as Element, value, {
      catalog: [...CATALOG, FIELD],
      procedures: PROCEDURES,
      call: ({ input }) => Promise.resolve(searchItems((input as { q?: unknown }).q)),
      theme: LIGHT,
      modules: { load: () => Promise.resolve({ mountTable: mount, mountField: mount, mountNote: mount }) },
      live: { gapMs: 0, clock: { now: () => 0, after: () => () => undefined } },
      onProblem: (problem) => void problems.push(problem),
      ...(id === undefined ? {} : { layout: { id } }),
    });
    if (made.tag === "err") throw new Error(made.error.words);
    await made.value.ready;
    await made.value.state.settled();
    return { page: made.value, inputs };
  };

  it("gives each block its own node, also in a second page of the document", async () => {
    const [first, second] = [await mounted(), await mounted("side")];
    expect([...first.inputs.keys()].toSorted()).toEqual(["page/filter", "page/hits", "page/list"]);
    expect([...second.inputs.keys()].toSorted()).toEqual(["side/filter", "side/hits", "side/list"]);
    expect([first.page.nodeId("list"), second.page.nodeId("list")]).toEqual(["page/list", "side/list"]);
    const spans = (await capture.spans()).filter((s) => s.name === MOUNT_SPAN);
    expect(spans).toHaveLength(6);
    for (const { attributes } of spans) expect(String(attributes[ATTR_NODE_ID]).endsWith(`/${String(attributes[ATTR_BLOCK_ID])}`)).toBe(true);
  });

  it("gives an update the node of its own block when the event of another block starts it", async () => {
    const { page, inputs } = await mounted();
    await capture.reset();
    inputs.get("page/filter")?.emit("change", { text: "ap" });
    await page.state.settled();
    await new Promise((done) => setTimeout(done, 0));
    const updates = (await capture.spans()).filter((s) => s.name === UPDATE_SPAN);
    expect(new Set(updates.map((s) => s.attributes[ATTR_NODE_ID]))).toEqual(new Set(["page/list", "page/hits"]));
    for (const { attributes } of updates) expect(attributes[ATTR_NODE_ID]).toBe(`page/${String(attributes[ATTR_BLOCK_ID])}`);
  });

  it("gives the value and the plan of the page, and no plan for a key with no block", async () => {
    const { page } = await mounted();
    expect(page.value).toEqual(filterValue());
    expect(page.plan("list")).toMatchObject({ kind: "draw", block: "list", data: { rows: searchItems("") } });
    expect([page.plan("none"), page.plan("constructor")]).toEqual([undefined, undefined]);
  });

  it("gives the problem of a view that the catalog lacks the node of its block", async () => {
    const value = filterValue();
    const problems: unknown[] = [];
    await mounted(undefined, { ...value, blocks: { ...value.blocks, list: { view: "chart.none", bind: "items" } } }, problems);
    expect(problems).toHaveLength(1);
    const logs = await capture.logRecords();
    expect(logs.map((log) => [log.attributes[ATTR_NODE_ID], log.attributes[ATTR_BLOCK_ID]])).toEqual([["page/list", "list"]]);
  });
});

describe("the contexts of the spans of a page", () => {
  const nodes = new Map<string, string | undefined>();
  let capture: OwnSdkTelemetryCapture;
  let unregister: () => void;
  beforeEach(() => {
    nodes.clear();
    // The host starts no context manager, so each context comes to the processor as a value.
    capture = captureTelemetry({
      spanProcessors: [{ onStart: (span, from) => void nodes.set(`${span.name} ${[span.attributes["page.action.id"], span.attributes[ATTR_BINDING_ID]].filter((id) => typeof id === "string").join("")}`, nodeIdOf(from)), onEnd: () => undefined, forceFlush: () => Promise.resolve(), shutdown: () => Promise.resolve() }],
    });
    unregister = capture.register();
  });
  afterEach(async () => {
    unregister();
    await capture.shutdown();
  });

  it("puts an action in the node of the block whose event started it, and a read of the page start in no node", async () => {
    const inputs = new Map<string, MountInput>();
    const mount = (_root: ShadowRoot, input: MountInput) => {
      inputs.set(input.node ?? "", input);
      return { update: () => undefined, unmount: () => undefined };
    };
    const made = mountPage(new FakeDocument().body as unknown as Element, filterValue(), {
      catalog: [...CATALOG, FIELD],
      procedures: PROCEDURES,
      call: () => Promise.resolve([]),
      theme: LIGHT,
      modules: { load: () => Promise.resolve({ mountTable: mount, mountField: mount }) },
      layout: { id: "main" },
    });
    if (made.tag === "err") throw new Error(made.error.words);
    await made.value.ready;
    expect([nodes.has(`${BINDING_SPAN} items`), nodes.get(`${BINDING_SPAN} items`)]).toEqual([true, undefined]);
    inputs.get("main/filter")?.emit("change", { text: "ap" });
    await new Promise((done) => setTimeout(done, 0));
    made.value.setTheme(DARK);
    expect([nodes.get(`${ACTION_SPAN} type`), nodes.get(`${ACTION_SPAN} search`)]).toEqual(["main/filter", "main/filter"]);
    expect([nodes.has(`${LOAD_SPAN} `), nodes.has(`${UPDATE_SPAN} `)]).toEqual([true, true]);
    expect(nodes.get(`${UPDATE_SPAN} `)).toMatch(/^main\//u);
  });
});
