import { ref } from "@mark1russell7/coeval";
import { seedOf } from "@mark1russell7/rigor-generators";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import { getNode } from "@mark1russell7/render-node";
import { context, SpanStatusCode, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CATALOG, FIELD, PROCEDURES, attackFixture, copyJson, filterValue, sampleValue, searchItems } from "../../test/fixtures.ts";
import type { PageAction, PageValue } from "../format.ts";
import { writeProblems } from "../host.ts";
import { planPage } from "../plan.ts";
import { ACTION_SPAN, ATTR_ACTION_COMMAND, ATTR_ACTION_ID, ATTR_ACTION_PROCEDURE, ATTR_BINDING_ID, BINDING_SPAN, STATE_METRICS } from "./action-telemetry.ts";
import { bindingReads, bindNode, pageState, stateNode, type CallRequest, type PageState, type PageStateOptions, type StateChange, type StateProblem } from "./state.ts";

const RUNS = { seed: seedOf("render-page/state"), numRuns: 60 };

/** The procedures of the test host: `items.search` filters the items, and `metrics.read` echoes its input. */
const answer = (request: CallRequest): unknown => {
  if (request.procedure === "items.search") return searchItems((request.input as { q?: unknown }).q);
  return { echo: request.input };
};

interface Host {
  readonly state: PageState;
  readonly calls: CallRequest[];
  readonly problems: StateProblem[];
  readonly changes: StateChange[];
}

/** This function makes the state of a page with a host that keeps each call, problem and change. */
const host = (page: PageValue, options: Partial<PageStateOptions> = {}): Host => {
  const calls: CallRequest[] = [];
  const problems: StateProblem[] = [];
  const changes: StateChange[] = [];
  const made = pageState(page, {
    procedures: PROCEDURES,
    call: (request) => {
      calls.push(request);
      return options.call === undefined ? Promise.resolve(answer(request)) : options.call(request);
    },
    onProblem: (p) => problems.push(p),
    onChange: (c) => changes.push(c),
    ...(options.link === undefined ? {} : { link: options.link }),
  });
  if (made.tag === "err") throw new Error(JSON.stringify(made.error));
  return { state: made.value, calls, problems, changes };
};

/** This function gives the rows of the result of a binding, or `undefined` when the binding has no rows. */
const rowsOf = (state: PageState, binding: string): unknown => {
  const bound = state.facts().bound[binding];
  return bound?.tag === "ok" ? bound.value.data["rows"] : undefined;
};

/** A page with one action of a guest attack. */
const withAction = (action: unknown): PageValue => ({ ...copyJson(attackFixture().page.value), actions: [action as PageAction] });

describe("the page state in the node store", () => {
  it("keeps each state field and the reads of each binding as nodes of render-node", async () => {
    const { state } = host(filterValue());
    await state.settled();
    expect(getNode(state.store, stateNode("filter"))).toBeDefined();
    expect(getNode(state.store, stateNode("found"))).toBeDefined();
    expect(getNode(state.store, bindNode("items"))?.reads).toEqual([[stateNode("filter")]]);
    expect(getNode(state.store, bindNode("found"))?.reads).toEqual([[stateNode("found")]]);
    expect(state.values()).toEqual({ filter: "", found: [] });
  });

  it("gives the state fields that a binding reads", () => {
    const sample = sampleValue();
    expect(bindingReads(sample.bindings["errors"]!, ["service", "detail"])).toEqual([]);
    // A binding with steps reads each field, because a step program can read the full state.
    expect(bindingReads(sample.bindings["latency"]!, ["service", "detail"])).toEqual(["service", "detail"]);
    expect(bindingReads({ ...sample.bindings["latency"]!, steps: [] }, ["service", "detail"])).toEqual(["service"]);
  });

  it("refuses a page that fails the form check", () => {
    const made = pageState({ ...filterValue(), actions: "no" }, { procedures: PROCEDURES, call: () => null });
    expect(made.tag).toBe("err");
  });

  it("takes the state of the address only for a field with keep link and a value that fits", async () => {
    const { state } = host(filterValue(), { link: { filter: "an", found: [{ id: "x" }] } });
    await state.settled();
    expect(state.values()).toEqual({ filter: "an", found: [] });
    expect(rowsOf(state, "items")).toEqual(searchItems("an"));
  });

  it("writes a field only with a value that fits its schema", () => {
    const { state } = host(filterValue());
    expect(state.set("filter", 3)).toEqual({ tag: "err", error: "the value does not fit the state field filter" });
    expect(state.set("nope", "x").tag).toBe("err");
    expect(state.set("found", [() => 1]).tag).toBe("err");
    expect(state.set("filter", "ch")).toEqual({ tag: "ok", value: undefined });
    expect(state.values()["filter"]).toBe("ch");
  });
});

describe("the filter page", () => {
  it("is a page that passes the write check of a host with a text field", () => {
    expect(writeProblems({ format: "page/1", id: "items", version: 1, updated: "2026-12-18T00:00:00Z", workspace: "team-a", type: "page", value: filterValue() }, { catalog: [...CATALOG, FIELD], procedures: PROCEDURES })).toEqual([]);
  });

  it("updates both lists from read calls when the filter changes", async () => {
    const { state, calls } = host(filterValue());
    await state.settled();
    expect(rowsOf(state, "items")).toEqual(searchItems(""));

    const outcomes = await state.dispatch("filter", "change", { text: "ap" });
    await state.settled();
    expect(outcomes.map((o) => o.kind)).toEqual(["set", "call"]);
    expect(state.values()).toEqual({ filter: "ap", found: searchItems("ap") });
    expect(rowsOf(state, "items")).toEqual(searchItems("ap"));
    expect(rowsOf(state, "found")).toEqual(searchItems("ap"));
    expect(calls.filter((c) => c.from === "search").map((c) => c.input)).toEqual([{ q: "ap" }]);
    expect(calls.filter((c) => c.from === "binding:items").map((c) => c.input)).toEqual([{ q: "" }, { q: "ap" }]);

    // The plan of the page draws the rows of the new filter.
    const plans = planPage(filterValue(), { catalog: [...CATALOG, FIELD], ...state.facts() });
    const list = plans.find((p) => p.block === "list");
    expect(list?.kind === "draw" ? list.data : undefined).toEqual({ rows: searchItems("ap") });
  });

  it("does not read a binding again when the filter keeps its value", async () => {
    const { state, calls } = host(filterValue());
    await state.settled();
    await state.dispatch("filter", "change", { text: "" });
    await state.settled();
    expect(calls.filter((c) => c.from === "binding:items")).toHaveLength(1);
  });

  it("tells the host which parts changed", async () => {
    const { state, changes } = host(filterValue());
    await state.settled();
    changes.length = 0;
    await state.dispatch("filter", "change", { text: "gr" });
    await state.settled();
    expect(changes.flatMap((c) => c.state).toSorted()).toEqual(["filter", "found"]);
    expect(changes.flatMap((c) => c.bound).toSorted()).toEqual(["found", "items"]);
    expect(changes.flatMap((c) => c.calls)).toEqual(["filter", "filter"]);
  });

  it("follows the last filter, in each order of the answers (property)", async () => {
    await fc.assert(
      fc.asyncProperty(fc.scheduler(), fc.array(fc.constantFrom("", "a", "ap", "an", "e", "zz", "ch"), { minLength: 1, maxLength: 6 }), async (s, texts) => {
        const { state } = host(filterValue(), { call: (request) => s.schedule(Promise.resolve(answer(request))) });
        const runs = texts.map((text) => state.dispatch("filter", "change", { text }));
        await s.waitAll();
        await Promise.all(runs);
        await s.waitAll();
        await state.settled();
        const last = texts[texts.length - 1];
        expect(state.values()["filter"]).toBe(last);
        expect(rowsOf(state, "items")).toEqual(searchItems(last));
        expect(state.values()["found"]).toEqual(searchItems(last));
      }),
      RUNS,
    );
  });

  it("aborts the signal of an old call when a newer call starts", async () => {
    const pending: CallRequest[] = [];
    const { state } = host(filterValue(), { call: (request) => (pending.push(request), new Promise(() => {})) });
    void state.dispatch("filter", "change", { text: "a" });
    void state.dispatch("filter", "change", { text: "b" });
    await Promise.resolve();
    const items = pending.filter((c) => c.from === "binding:items");
    expect(items.map((c) => c.signal.aborted)).toEqual([true, true, false]);
    state.stop();
    expect(pending.every((c) => c.signal.aborted)).toBe(true);
  });
});

describe("the command call", () => {
  it("runs the read procedure with its input from the state and writes the output to the field into", async () => {
    const { state, calls } = host(sampleValue());
    const outcomes = await state.dispatch("picker", "pick", { id: "api" });
    expect(outcomes).toEqual([
      { kind: "set", action: "pick", field: "service" },
      { kind: "call", action: "load", procedure: "metrics.read", into: "detail" },
    ]);
    const load = calls.find((c) => c.from === "load");
    expect(load?.input).toEqual({ service: "api", window: { type: "hour", value: 1 } });
    expect(state.values()["detail"]).toEqual({ echo: load?.input });
  });

  it("marks the block busy during the call, and failed when the call throws", async () => {
    let fail: (cause: unknown) => void = () => {};
    const { state, problems } = host(sampleValue(), { call: (request) => (request.from === "load" ? new Promise((_, reject) => (fail = reject)) : Promise.resolve([])) });
    const run = state.dispatch("picker", "pick", { id: "api" });
    await new Promise((r) => setTimeout(r, 0));
    expect(state.facts().calls).toEqual({ picker: { busy: true } });
    fail(new Error("the server is down"));
    const outcomes = await run;
    expect(outcomes[1]).toMatchObject({ kind: "problem", problem: { kind: "call", words: "the server is down" } });
    expect(state.facts().calls).toEqual({ picker: { failed: "the server is down" } });
    expect(problems.filter((p) => p.action !== undefined).map((p) => p.kind)).toEqual(["call"]);
    expect(state.values()).not.toHaveProperty("detail");
  });

  it("does not write an output that does not fit the field into", async () => {
    const value = filterValue();
    const { state, problems } = host(value, { call: () => Promise.resolve({ not: "a list" }) });
    await state.settled();
    const outcomes = await state.dispatch("filter", "change", { text: "a" });
    expect(outcomes[1]).toMatchObject({ kind: "problem", problem: { kind: "output" } });
    expect(state.values()["found"]).toEqual([]);
    expect(problems.some((p) => p.kind === "output")).toBe(true);
  });
});

describe("the read rule at the run of an action", () => {
  const attacks = attackFixture().attacks.filter((a) => a.stage === "host");

  for (const attack of attacks) {
    it(`starts no call: ${attack.name}`, async () => {
      const { state, calls, problems } = host(withAction(attack.action));
      const outcomes = await state.dispatch("button", "pick", { id: "go" });
      expect(calls).toEqual([]);
      expect(outcomes).toHaveLength(1);
      expect(outcomes[0]).toMatchObject({ kind: "problem", problem: { kind: "refused" } });
      expect(problems.map((p) => p.kind)).toEqual(["refused"]);
      expect(state.values()).toEqual({});
    });
  }

  it("refuses a write procedure in the source of a binding", async () => {
    const page = filterValue();
    const value: PageValue = { ...page, bindings: { ...page.bindings, items: { ...page.bindings["items"]!, source: { kind: "procedure", name: "pages.save", args: { q: { $state: "filter" } } } } } };
    const { state, calls, problems } = host(value);
    await state.settled();
    expect(calls.filter((c) => c.procedure === "pages.save")).toEqual([]);
    expect(state.facts().bound["items"]?.tag).toBe("err");
    expect(problems.find((p) => p.binding === "items")?.words).toContain("pages.save is not a read procedure");
  });

  it("serves the kind procedure itself, so an adapter of the host cannot skip the rule", async () => {
    const page = filterValue();
    const value: PageValue = { ...page, bindings: { ...page.bindings, items: { ...page.bindings["items"]!, source: { kind: "procedure", name: "pages.save" } } } };
    let read = 0;
    const made = pageState(value, { procedures: PROCEDURES, call: () => [], adapters: { procedure: { read: () => ((read += 1), []) } } });
    if (made.tag === "err") throw new Error("the page is bad");
    await made.value.settled();
    expect(read).toBe(0);
    expect(made.value.facts().bound["items"]?.tag).toBe("err");
  });

  it("refuses a set with a value that does not fit the field", async () => {
    const action = { id: "bad", label: "Bad", on: { block: "button", event: "pick" }, command: { set: "target", value: ref("event", "missing") } };
    const { state, problems } = host(withAction(action));
    const outcomes = await state.dispatch("button", "pick", { id: "go" });
    expect(outcomes[0]).toMatchObject({ kind: "problem", problem: { kind: "invalid" } });
    expect(problems[0]?.problems?.[0]?.pointer).toBe("/actions/0/command/value");
  });
});

describe("the telemetry of the page state", () => {
  let capture: OwnSdkTelemetryCapture;
  let unregister: () => void;

  beforeEach(() => {
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
    capture = captureTelemetry();
    unregister = capture.register();
  });

  afterEach(async () => {
    unregister();
    context.disable();
    await capture.shutdown();
  });

  it("gives a span for each action run, and the call runs in the span of its action", async () => {
    const active: (string | undefined)[] = [];
    const { state } = host(filterValue(), { call: (request) => ((active.push(trace.getActiveSpan()?.spanContext().spanId)), Promise.resolve(answer(request))) });
    await state.settled();
    await state.dispatch("filter", "change", { text: "ap" });
    await state.settled();
    const spans = await capture.spans();
    const runs = spans.filter((s) => s.name === ACTION_SPAN);
    expect(runs.map((s) => s.attributes)).toEqual([
      { [ATTR_ACTION_ID]: "type", [ATTR_ACTION_COMMAND]: "set" },
      { [ATTR_ACTION_ID]: "search", [ATTR_ACTION_COMMAND]: "call", [ATTR_ACTION_PROCEDURE]: "items.search" },
    ]);
    const search = runs[1]!;
    expect(active).toContain(search.spanContext().spanId);
    // The set of the filter starts the read of the binding items: the span of the read is a child of the set.
    const reads = spans.filter((s) => s.name === BINDING_SPAN && s.attributes[ATTR_BINDING_ID] === "items");
    expect(reads).toHaveLength(2);
    expect(reads[1]?.parentSpanContext?.spanId).toBe(runs[0]?.spanContext().spanId);
    const points = (await capture.metricPoints()).filter((p) => p.name === STATE_METRICS.actionDuration);
    expect(points.map((p) => p.attributes)).toEqual([{ [ATTR_ACTION_COMMAND]: "set" }, { [ATTR_ACTION_COMMAND]: "call" }]);
  });

  it("gives one error record for a refused call, with the trace link of the failed span", async () => {
    const attack = attackFixture().attacks.find((a) => a.name === "a write procedure")!;
    const { state, problems } = host(withAction(attack.action));
    await state.dispatch("button", "pick", { id: "go" });
    const spans = await capture.spans();
    const run = spans.find((s) => s.name === ACTION_SPAN);
    expect(run?.status.code).toBe(SpanStatusCode.ERROR);
    expect(problems[0]?.record).toMatchObject({ traceId: run?.spanContext().traceId, spanId: run?.spanContext().spanId });
    const logs = await capture.logRecords();
    expect(logs.map((l) => l.attributes["error.record.id"])).toEqual([problems[0]?.record.id]);
    const counts = (await capture.metricPoints()).filter((p) => p.name === STATE_METRICS.problems);
    expect(counts.map((p) => p.attributes)).toEqual([{ "error.type": "refused" }]);
  });
});
