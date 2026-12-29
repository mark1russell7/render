import { ref } from "@mark1russell7/coeval";
import { seedOf } from "@mark1russell7/rigor-generators";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import { batch, setValue, type NodeStore } from "@mark1russell7/render-node";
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
    ...(options.adapters === undefined ? {} : { adapters: options.adapters }),
    ...(options.follow === undefined ? {} : { follow: options.follow }),
    ...(options.runStep === undefined ? {} : { runStep: options.runStep }),
  });
  if (made.tag === "err") throw new Error(JSON.stringify(made.error));
  return { state: made.value, calls, problems, changes };
};

/** This function gives the rows of the result of a binding, or `undefined` when the binding has no rows. */
const rowsOf = (state: PageState, binding: string): unknown => {
  const bound = state.facts().bound[binding];
  return bound?.tag === "ok" ? bound.value.data["rows"] : undefined;
};

/** The rows that the action `keep` of the race page writes to the field `found`. */
const KEPT = [{ id: "k", name: "kept" }];

/**
 * This function gives the filter page with two more actions into the field `found`: `again` calls `items.search` for
 * the text `e`, and `keep` writes the payload of its event. So three actions write the same field.
 */
const raceValue = (): PageValue => {
  const page = filterValue();
  return {
    ...page,
    actions: [
      ...page.actions,
      { id: "again", label: "Search again", on: { block: "hits", event: "pick" }, command: { call: { type: "items.search", value: { q: { type: "lit", value: "e" } } }, into: "found" } },
      { id: "keep", label: "Keep the rows", on: { block: "hits", event: "keep" }, command: { set: "found" } },
    ] as PageAction[],
  };
};

/** A deferred answer: the test gives the answer of a call when it wants. */
interface Deferred {
  readonly request: CallRequest;
  readonly give: () => void;
}

/** This function lets the macrotasks run, so each pending call is in the list of the host. */
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** This function gives `done` when the promise ends in 50 ms, else `hang`. */
const endsSoon = (promise: Promise<unknown>): Promise<"done" | "hang"> => Promise.race([promise.then(() => "done" as const), new Promise<"hang">((r) => setTimeout(() => r("hang"), 50))]);

/** A page with one action of a guest attack. */
const withAction = (action: unknown): PageValue => ({ ...copyJson(attackFixture().page.value), actions: [action as PageAction] });

describe("the page state in the node store", () => {
  it("starts a field with the plain data of its literal document", () => {
    const page = filterValue();
    const { state } = host({ ...page, state: { ...page.state, axis: { schema: { type: "object" }, initial: { type: "lit", value: { type: "time", value: 0 } } } } });
    expect(state.facts().state["axis"]).toEqual({ type: "time", value: 0 });
  });

  it("keeps each state field and the reads of each binding as nodes of render-node", async () => {
    const { state } = host(filterValue());
    await state.settled();
    expect(state.store.nodes.get(stateNode("filter"))).toBeDefined();
    expect(state.store.nodes.get(stateNode("found"))).toBeDefined();
    expect(state.store.nodes.get(bindNode("items"))?.reads).toEqual([[stateNode("filter")]]);
    expect(state.store.nodes.get(bindNode("found"))?.reads).toEqual([[stateNode("found")]]);
    expect(state.values()).toEqual({ filter: "", found: [] });
  });

  it("gives the state fields that a binding reads", () => {
    const sample = sampleValue();
    expect(bindingReads(sample.bindings["errors"]!, ["service", "detail"])).toEqual([]);
    // A binding with steps reads each field, because a step program can read the full state.
    expect(bindingReads(sample.bindings["latency"]!, ["service", "detail"])).toEqual(["service", "detail"]);
    expect(bindingReads({ ...sample.bindings["latency"]!, steps: [] }, ["service", "detail"])).toEqual(["service"]);
  });

  it("gives a step each declared state field, with null for a field with no value", async () => {
    const page = filterValue();
    const items = page.bindings["items"]!;
    const stepped: PageValue = {
      ...page,
      state: { ...page.state, picked: { schema: { type: "string" } } },
      bindings: { ...page.bindings, items: { ...items, steps: [{ program: { keep: "all" }, limit: 100, budgetMs: 50 }] } },
    };
    const seen: unknown[] = [];
    const { state, problems, calls } = host(stepped, {
      runStep: (_step, rows, stepContext) => {
        seen.push(stepContext.state);
        return { tag: "ok", value: rows };
      },
    });
    await state.settled();
    expect(seen).toEqual([{ filter: "", found: [], picked: null }]);
    // The state of the page keeps the difference: a field with no value is not in it.
    expect(state.values()).toEqual({ filter: "", found: [] });

    state.set("picked", "a");
    await state.settled();
    expect(seen.at(-1)).toEqual({ filter: "", found: [], picked: "a" });
    expect(problems).toEqual([]);
    expect(calls).toHaveLength(2);
  });

  it("keeps the error of an argument that reads a field with no value, for a binding with steps", async () => {
    const page = filterValue();
    const items = page.bindings["items"]!;
    const { state, problems, calls } = host(
      {
        ...page,
        state: { ...page.state, picked: { schema: { type: "string" } } },
        bindings: { ...page.bindings, items: { ...items, source: { ...items.source, args: { q: { $state: "picked" } } }, steps: [{ program: {}, limit: 100, budgetMs: 50 }] } },
      },
      { runStep: (_step, rows) => ({ tag: "ok", value: rows }) },
    );
    await state.settled();
    expect(calls).toEqual([]);
    expect(problems.map((p) => p.kind)).toEqual(["binding"]);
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

  it("keeps a copy of a value, so a change in place of the value of the caller changes no state", () => {
    const { state } = host(filterValue());
    const rows = [{ id: "a", name: "apple" }];
    expect(state.set("found", rows).tag).toBe("ok");
    rows[0]!.name = "changed";
    rows.push({ id: "b", name: "banana" });
    expect(state.values()["found"]).toEqual([{ id: "a", name: "apple" }]);
    // The expression of the node is the source of truth: a later evaluation reads it, so it holds a copy.
    expect(state.store.nodes.get(stateNode("found"))?.expr).toEqual({ type: "lit", value: [{ id: "a", name: "apple" }] });
    // A write of the same object after a change in place is a new value: the binding reads it again.
    expect(state.set("found", rows).tag).toBe("ok");
    expect(state.values()["found"]).toEqual(rows);
    expect(state.store.nodes.get(bindNode("found"))?.value).toEqual({ tag: "some", value: { found: rows } });
  });

  it("refuses the event of a dispatch when its payload is not JSON, and runs no action", async () => {
    const { state, calls, problems } = host(raceValue());
    await state.settled();
    const outcomes = await state.dispatch("hits", "keep", [{ id: "d", when: new Date(0) }]);
    expect(outcomes).toMatchObject([{ kind: "problem", action: "keep", problem: { kind: "invalid" } }]);
    expect(problems.map((p) => p.kind)).toEqual(["invalid"]);
    expect(state.values()["found"]).toEqual([]);
    expect(calls.filter((c) => !c.from.startsWith("binding:"))).toEqual([]);
  });

  it("refuses a write of the page state inside an outer batch of the store, because its reads would not run", async () => {
    const { state } = host(filterValue());
    await state.settled();
    // The store of a page is read-only for the host: a write of render-node does not take it.
    // @ts-expect-error The type PageStore has no ops, so setValue refuses it.
    const skip = (): void => setValue(state.store, stateNode("filter"), 3);
    expect(skip).toBeTypeOf("function");
    // A cast skips the type, and the runtime refuses the write.
    expect(() => batch(state.store as NodeStore, () => state.set("filter", "ap"))).toThrow("inside an outer batch");
  });

  it("makes the writes of a batch of the page one change, and reads each binding after it", async () => {
    const { state, calls, changes } = host(filterValue());
    await state.settled();
    changes.length = 0;
    state.batch(() => {
      expect(state.set("filter", "ap").tag).toBe("ok");
      expect(state.set("found", searchItems("ch")).tag).toBe("ok");
    });
    await state.settled();
    expect(changes[0]?.state.toSorted()).toEqual(["filter", "found"]);
    expect(calls.filter((c) => c.from === "binding:items").map((c) => c.input)).toEqual([{ q: "" }, { q: "ap" }]);
    expect(rowsOf(state, "found")).toEqual(searchItems("ch"));
  });

  it("does not wait in settled for a read that a newer read replaced", async () => {
    let first = true;
    const { state } = host(filterValue(), { call: (request) => (first && request.from === "binding:items" ? ((first = false), new Promise(() => {})) : Promise.resolve(answer(request))) });
    expect(state.set("filter", "ap").tag).toBe("ok");
    expect(await endsSoon(state.settled())).toBe("done");
    expect(rowsOf(state, "items")).toEqual(searchItems("ap"));
  });

  it("does not wait in settled for a read after stop", async () => {
    const { state } = host(filterValue(), { call: () => new Promise(() => {}) });
    state.stop();
    expect(await endsSoon(state.settled())).toBe("done");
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
    const step = fc.oneof(
      fc.record({ kind: fc.constant("type" as const), text: fc.constantFrom("", "a", "ap", "an", "e", "zz", "ch") }),
      fc.constant({ kind: "again" as const }),
      fc.constant({ kind: "keep" as const }),
    );
    await fc.assert(
      fc.property(fc.scheduler(), fc.array(step, { minLength: 1, maxLength: 6 }), async (s, steps) => {
        const { state, calls } = host(raceValue(), { call: (request) => s.schedule(Promise.resolve(answer(request))) });
        const count = (from: string): number => calls.filter((c) => c.from === from).length;
        const runs: Promise<unknown>[] = [];
        // Each dispatch starts after the call of the previous one is pending, so each call reads its own state.
        for (const one of steps) {
          if (one.kind === "keep") {
            runs.push(state.dispatch("hits", "keep", KEPT));
            continue;
          }
          const from = one.kind === "type" ? "search" : "again";
          const before = count(from);
          runs.push(one.kind === "type" ? state.dispatch("filter", "change", { text: one.text }) : state.dispatch("hits", "pick", {}));
          while (count(from) === before) await tick();
        }
        await s.waitAll();
        await Promise.all(runs);
        await s.waitAll();
        await state.settled();
        const typed = steps.filter((one) => one.kind === "type");
        const filter = typed.length === 0 ? "" : typed[typed.length - 1]!.text;
        const last = steps[steps.length - 1]!;
        const found = last.kind === "keep" ? KEPT : searchItems(last.kind === "type" ? last.text : "e");
        expect(state.values()["filter"]).toBe(filter);
        expect(rowsOf(state, "items")).toEqual(searchItems(filter));
        expect(state.values()["found"]).toEqual(found);
        expect(state.facts().calls).toEqual({});
      }),
      RUNS,
    );
  });

  it("keeps the rows of the newer call when an older call of another action into the same field answers last", async () => {
    const pending: Deferred[] = [];
    const { state } = host(raceValue(), {
      call: (request) => (request.from.startsWith("binding:") ? Promise.resolve(answer(request)) : new Promise((resolve) => pending.push({ request, give: () => resolve(answer(request)) }))),
    });
    await state.settled();
    const older = state.dispatch("filter", "change", { text: "ap" });
    await tick();
    const newer = state.dispatch("hits", "pick", {});
    await tick();
    expect(pending.map((p) => p.request.from)).toEqual(["search", "again"]);
    expect(pending[0]?.request.signal.aborted).toBe(true);
    pending[1]?.give();
    expect(await newer).toEqual([{ kind: "call", action: "again", procedure: "items.search", into: "found" }]);
    pending[0]?.give();
    expect((await older).map((o) => o.kind)).toEqual(["set", "stale"]);
    expect(state.values()["found"]).toEqual(searchItems("e"));
    // The stale call clears the busy mark of its block.
    expect(state.facts().calls).toEqual({});
  });

  it("drops a pending call into a field when a set writes that field", async () => {
    const pending: Deferred[] = [];
    const { state } = host(raceValue(), {
      call: (request) => (request.from.startsWith("binding:") ? Promise.resolve(answer(request)) : new Promise((resolve) => pending.push({ request, give: () => resolve(answer(request)) }))),
    });
    await state.settled();
    const search = state.dispatch("filter", "change", { text: "ap" });
    await tick();
    expect(await state.dispatch("hits", "keep", KEPT)).toEqual([{ kind: "set", action: "keep", field: "found" }]);
    pending[0]?.give();
    expect((await search).map((o) => o.kind)).toEqual(["set", "stale"]);
    expect(state.values()["found"]).toEqual(KEPT);
    expect(state.facts().calls).toEqual({});
  });

  it("aborts the signal of an old call when a newer call starts", async () => {
    const pending: CallRequest[] = [];
    const { state } = host(filterValue(), { call: (request) => (pending.push(request), new Promise(() => {})) });
    // oxlint-disable-next-line typescript/no-floating-promises -- The calls of the host never end, so no test can wait for them.
    for (const text of ["a", "b"]) void state.dispatch("filter", "change", { text });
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

describe("the follow of a live source", () => {
  /** A page whose binding reads the source `items` of the kind `feed`, with the state field `filter`. */
  const feedValue = (): PageValue => {
    const page = filterValue();
    return { ...page, bindings: { ...page.bindings, items: { ...page.bindings["items"]!, source: { kind: "feed", name: "items", args: { q: { $state: "filter" } } } } } };
  };

  /** A live source that a test drives. With `atOnce`, each follow gives its argument as a row before the source gives its stop. */
  const feed = (atOnce = false) => {
    const follows: { readonly q: unknown; readonly emit: (output: unknown) => void; readonly fail: (cause: unknown) => void; stops: number }[] = [];
    let reads = 0;
    return {
      follows,
      reads: () => reads,
      adapters: {
        feed: {
          read: () => {
            reads += 1;
            return [];
          },
          subscribe: (request: { readonly args: { readonly q?: unknown } }, emit: (output: unknown) => void, fail: (cause: unknown) => void) => {
            const follow = { q: request.args.q, emit, fail, stops: 0 };
            follows.push(follow);
            if (atOnce) emit([{ id: request.args.q }]);
            return () => {
              follow.stops += 1;
            };
          },
        },
      },
    };
  };

  it("is off by default: the state reads the source one time", async () => {
    const source = feed();
    const { state } = host(feedValue(), { adapters: source.adapters });
    await state.settled();
    expect([source.reads(), source.follows.length]).toEqual([1, 0]);
  });

  it("gives each output as a new result, and ends settled with the first one", async () => {
    const source = feed();
    const { state, changes } = host(feedValue(), { adapters: source.adapters, follow: true });
    expect(await endsSoon(state.settled())).toBe("hang");
    source.follows[0]!.emit([{ id: "a" }]);
    expect(await endsSoon(state.settled())).toBe("done");
    source.follows[0]!.emit([{ id: "b" }]);
    expect(rowsOf(state, "items")).toEqual([{ id: "b" }]);
    expect(changes.filter((c) => c.bound.includes("items"))).toHaveLength(2);
    expect(source.reads()).toBe(0);
  });

  it("stops the old follow and starts a new one when a field of its arguments changes", () => {
    const source = feed();
    const { state } = host(feedValue(), { adapters: source.adapters, follow: true });
    state.set("filter", "ap");
    expect(source.follows.map((f) => [f.q, f.stops])).toEqual([["", 1], ["ap", 0]]);
    source.follows[0]!.emit([{ id: "old" }]);
    expect(rowsOf(state, "items")).toBeUndefined();
    state.stop();
    source.follows[1]!.emit([{ id: "late" }]);
    expect([rowsOf(state, "items"), source.follows.map((f) => f.stops)]).toEqual([undefined, [1, 1]]);
  });

  it("stops a follow whose first output makes the host change its arguments, before the source gave its stop", () => {
    const source = feed(true);
    let state: PageState | undefined;
    const made = pageState(feedValue(), {
      procedures: PROCEDURES,
      call: () => [],
      adapters: source.adapters,
      follow: true,
      onChange: (change) => {
        if (change.bound.includes("items") && state?.values()["filter"] === "x") state.set("filter", "y");
      },
    });
    if (made.tag === "err") throw new Error("the page is bad");
    state = made.value;
    state.set("filter", "x");
    expect(source.follows.map((f) => [f.q, f.stops])).toEqual([["", 1], ["x", 1], ["y", 0]]);
  });

  it("gives a problem for each failure of the source, and good data after it", () => {
    const source = feed();
    const { state, problems } = host(feedValue(), { adapters: source.adapters, follow: true });
    source.follows[0]!.fail(new Error("the feed closed"));
    expect(state.facts().bound["items"]?.tag).toBe("err");
    source.follows[0]!.emit([{ id: "a" }]);
    expect(rowsOf(state, "items")).toEqual([{ id: "a" }]);
    expect(problems.map((p) => [p.kind, p.binding])).toEqual([["binding", "items"]]);
  });

  it("gives one span and one duration for each follow, to its first result, and marks a follow that ended before it", async () => {
    const capture = captureTelemetry();
    const unregister = capture.register();
    try {
      const source = feed();
      const { state } = host(feedValue(), { adapters: source.adapters, follow: true });
      state.set("filter", "ap");
      source.follows[1]!.emit([{ id: "a" }]);
      source.follows[1]!.emit([{ id: "b" }]);
      await state.settled();
      await tick();
      const spans = (await capture.spans()).filter((s) => s.name === BINDING_SPAN && s.attributes[ATTR_BINDING_ID] === "items");
      expect(spans.map((s) => s.attributes["page.state.stale"])).toEqual([true, undefined]);
      const points = (await capture.metricPoints()).filter((p) => p.name === STATE_METRICS.bindingDuration && p.attributes["page.binding.source"] === "feed");
      expect(points.map((p) => p.attributes["page.state.stale"])).toEqual([true, undefined]);
    } finally {
      unregister();
      await capture.shutdown();
    }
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

  it("ends the span of a run and records its duration when the problem callback of the host throws", async () => {
    const attack = attackFixture().attacks.find((a) => a.name === "a write procedure")!;
    const made = pageState(withAction(attack.action), { procedures: PROCEDURES, call: () => null, onProblem: () => { throw new Error("the host failed"); } });
    if (made.tag === "err") throw new Error("the page is bad");
    await expect(made.value.dispatch("button", "pick", { id: "go" })).rejects.toThrow("the host failed");
    const runs = (await capture.spans()).filter((s) => s.name === ACTION_SPAN);
    expect(runs).toHaveLength(1);
    expect(runs[0]?.status.code).toBe(SpanStatusCode.ERROR);
    const points = (await capture.metricPoints()).filter((p) => p.name === STATE_METRICS.actionDuration);
    expect(points).toHaveLength(1);
  });

  it("ends the span of a set and records its duration when the change callback of the host throws", async () => {
    let ready = false;
    const made = pageState(filterValue(), { procedures: PROCEDURES, call: (request) => Promise.resolve(answer(request)), onChange: () => { if (ready) throw new Error("the host failed"); } });
    if (made.tag === "err") throw new Error("the page is bad");
    await made.value.settled();
    ready = true;
    await expect(made.value.dispatch("filter", "change", { text: "ap" })).rejects.toThrow("the host failed");
    const runs = (await capture.spans()).filter((s) => s.name === ACTION_SPAN);
    expect(runs.map((s) => s.attributes[ATTR_ACTION_ID])).toEqual(["type"]);
    expect(runs[0]?.status.code).toBe(SpanStatusCode.ERROR);
    const points = (await capture.metricPoints()).filter((p) => p.name === STATE_METRICS.actionDuration);
    expect(points).toHaveLength(1);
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
