import { seedOf } from "@mark1russell7/rigor-generators";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import { context, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeDocument } from "../../test/dom.ts";
import { CATALOG, FIELD, filterValue, PROCEDURES, searchItems } from "../../test/fixtures.ts";
import { LIGHT } from "../../test/themes.ts";
import type { PageValue } from "../format.ts";
import { PAGE_SPAN } from "../runtime/page-telemetry.ts";
import * as runtime from "../runtime/index.ts";
import type { CallRequest } from "../runtime/state.ts";
import { earlyReads } from "./early-reads.ts";
import { ATTR_EARLY_READ_OUTCOME, EARLY_READ_SPAN, START_METRICS, START_SPAN, startPage, type PageRuntime, type StartPageOptions } from "./index.ts";

/** A host whose runtime loads when the test says so. */
const host = (page: unknown, options: Partial<StartPageOptions> = {}) => {
  const calls: CallRequest[] = [];
  const document = new FakeDocument();
  const gate = Promise.withResolvers<PageRuntime>();
  const mount = () => ({ update: () => undefined, unmount: () => undefined });
  const result = startPage(document.body as unknown as Element, page, {
    catalog: [...CATALOG, FIELD],
    procedures: PROCEDURES,
    call: (request) => {
      calls.push(request);
      return Promise.resolve(searchItems((request.input as { q?: unknown }).q));
    },
    theme: LIGHT,
    modules: { load: () => Promise.resolve({ mountTable: mount, mountChart: mount, mountNote: mount, mountField: mount }) },
    loadRuntime: () => gate.promise,
    ...options,
  });
  const mounted = async () => {
    gate.resolve(runtime);
    const made = await result;
    if (made.tag === "err") throw new Error(made.error.words);
    return made.value;
  };
  return { calls, document, gate, result, mounted };
};

/** A page with one binding of the procedure `items.search` with these arguments. */
const pageWith = (args: unknown, initial: unknown = "", more: object = {}): PageValue => {
  const value = filterValue();
  return { ...value, state: { ...value.state, filter: { schema: {}, initial, keep: "link" } }, bindings: { ...value.bindings, items: { source: { kind: "procedure", name: "items.search", ...(args === undefined ? {} : { args }), ...more }, shape: "table", map: { rows: { fields: {} } } } } } as unknown as PageValue;
};

describe("the start of a page", () => {
  it("starts each read before the runtime is there, and the runtime takes the answer", async () => {
    const one = host(filterValue());
    expect(one.calls.map(({ procedure, input, from }) => ({ procedure, input, from }))).toEqual([{ procedure: "items.search", input: { q: "" }, from: "binding:items" }]);
    expect(one.document.body.children).toEqual([]);
    const page = await one.mounted();
    await page.state.settled();
    expect(one.calls).toHaveLength(1);
    expect(one.calls[0]?.signal.aborted).toBe(false);
    expect(page.state.facts().bound["items"]).toMatchObject({ tag: "ok", value: { data: { rows: searchItems("") } } });
    // The next read of the binding is a call of its own.
    page.state.set("filter", "ap");
    await page.state.settled();
    expect(one.calls.map((c) => c.input)).toEqual([{ q: "" }, { q: "ap" }]);
  });

  it("aborts an early read when a newer read replaces it, and when the page ends", async () => {
    const calls: CallRequest[] = [];
    const never = (request: CallRequest) => (calls.push(request), new Promise(() => undefined));
    const one = await host(filterValue(), { call: never }).mounted();
    one.state.set("filter", "ap");
    expect(calls.map((c) => c.signal.aborted)).toEqual([true, false]);
    const two = await host(filterValue(), { call: never }).mounted();
    two.unmount();
    expect(calls.at(-1)?.signal.aborted).toBe(true);
  });

  it("gives the failure of an early read to the page, one time, and also when the call throws", async () => {
    for (const call of [() => Promise.reject(new Error("the host is down")), () => { throw new Error("the host is down"); }]) {
      const problems: string[] = [];
      const page = await host(filterValue(), { call, onProblem: (p) => void problems.push(`${p.kind}: ${p.words}`) }).mounted();
      await page.state.settled();
      expect(problems).toHaveLength(1);
      expect(problems[0]).toMatch(/^binding: .*the host is down/);
    }
  });

  it("gives the problem of a bad page as mountPage does, with an empty container, and aborts its reads", async () => {
    const bad = { ...filterValue(), title: 7 };
    const one = host(bad);
    one.gate.resolve(runtime);
    const made = await one.result;
    expect(made).toMatchObject({ tag: "err", error: { kind: "page", problems: [{ pointer: "/title" }] } });
    expect(one.document.body.children).toEqual([]);
    expect(one.calls.map((c) => c.signal.aborted)).toEqual([true]);
  });

  it("gives a problem with a record when the runtime does not load, and aborts its reads", async () => {
    const one = host(filterValue());
    one.gate.reject(new Error("404"));
    expect(await one.result).toMatchObject({ tag: "err", error: { kind: "runtime", words: "the runtime of the page did not load", record: { message: "the runtime of the page did not load" } } });
    expect(one.calls.map((c) => c.signal.aborted)).toEqual([true]);
  });
});

describe("the early reads", () => {
  const started = (page: unknown, link?: Readonly<Record<string, unknown>>) => {
    const calls: CallRequest[] = [];
    earlyReads(page, { procedures: PROCEDURES, call: (request) => void calls.push(request), ...(link === undefined ? {} : { link }) });
    return calls.map((c) => c.input);
  };

  it("start only a call whose input the page gives and that the read rule permits", () => {
    expect(started(pageWith({ q: { $state: "filter" }, n: 3, all: null }, "x"))).toEqual([{ q: "x", n: 3, all: null }]);
    expect(started(pageWith(undefined))).toEqual([{}]);
    expect(started(pageWith({ q: { $state: "filter" } }), { filter: "ban" })).toEqual([]);
    expect(started(pageWith({ q: { $state: "filter" } }, { deep: 1 }))).toEqual([]);
    expect(started(pageWith({ q: { $state: "absent" } }))).toEqual([]);
    expect(started(pageWith({ q: ["list"] }))).toEqual([]);
    expect(started(pageWith({}, "", { name: "pages.publish" }))).toEqual([]);
    expect(started(pageWith({}, "", { name: "users.list" }))).toEqual([]);
    expect(started(pageWith({}, "", { kind: "feed" }))).toEqual([]);
    const { items } = pageWith({}).bindings;
    expect(started({ bindings: Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`b${i}`, items])) })).toEqual([]);
  });

  it("do not throw for a page of any form (property)", async () => {
    const part = fc.letrec((tie) => ({
      any: fc.oneof({ depthSize: "small" }, fc.jsonValue({ maxDepth: 1 }), fc.dictionary(fc.constantFrom("bindings", "state", "source", "kind", "name", "args", "$state", "initial", "rows"), tie("any"), { maxKeys: 5 }), fc.constantFrom("procedure", "items.search", "rows")),
    })).any;
    await fc.assert(fc.property(part, (page) => {
      expect(started(page)).toBeInstanceOf(Array);
    }), { seed: seedOf("render-page/early-reads"), numRuns: 500 });
  });

  it("change nothing for the runtime: the page has the same data, and each input goes out one time (property)", async () => {
    const arg = fc.oneof(fc.constantFrom<unknown>("", "ap", 0, -0, true, null), fc.constant({ $state: "filter" }), fc.constant([1, { $state: "filter" }]));
    await fc.assert(
      fc.property(fc.dictionary(fc.constantFrom("q", "n", "1", "all"), arg), fc.constantFrom<unknown>("", "an", 3, { a: 1 }), fc.option(fc.constantFrom("ban", "ap"), { nil: undefined }), async (args, initial, linked) => {
        const page = pageWith(args, initial);
        const link = linked === undefined ? {} : { link: { filter: linked } };
        const early = host(page, link);
        const plain: CallRequest[] = [];
        const direct = await host(page, { ...link, loadRuntime: () => Promise.resolve({ mountPage: (c, p, o) => runtime.mountPage(c, p, { ...o, call: (r) => (plain.push(r), searchItems((r.input as { q?: unknown }).q)) }) }) }).mounted();
        const fast = await early.mounted();
        await Promise.all([fast.state.settled(), direct.state.settled()]);
        expect(fast.state.facts()).toEqual(direct.state.facts());
        expect(early.calls.map((c) => c.input)).toEqual(plain.map((c) => c.input));
      }),
      { seed: seedOf("render-page/start"), numRuns: 100 },
    );
  });
});

describe("the telemetry of the start", () => {
  let telemetry: OwnSdkTelemetryCapture;
  let unregister: () => void;
  beforeEach(() => {
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
    telemetry = captureTelemetry();
    unregister = telemetry.register();
  });
  afterEach(async () => {
    unregister();
    context.disable();
    await telemetry.shutdown();
  });

  it("has one trace for the start, the early call of the host and the mount, and counts each read by its end", async () => {
    const traces: (string | undefined)[] = [];
    const page = await host(filterValue(), { call: () => (traces.push(trace.getActiveSpan()?.spanContext().spanId), []) }).mounted();
    await page.ready;
    await page.state.settled();
    const spans = await telemetry.spans();
    const start = spans.find((s) => s.name === START_SPAN)!;
    const read = spans.find((s) => s.name === EARLY_READ_SPAN)!;
    const mount = spans.find((s) => s.name === PAGE_SPAN)!;
    expect([read.parentSpanContext?.spanId, mount.parentSpanContext?.spanId]).toEqual([start.spanContext().spanId, start.spanContext().spanId]);
    expect(traces).toEqual([read.spanContext().spanId]);
    const bad = host({ ...filterValue(), title: 7 });
    bad.gate.resolve(runtime);
    await bad.result;
    const points = await telemetry.metricPoints();
    expect(new Set(points.filter((p) => p.name === START_METRICS.reads).map((p) => p.attributes[ATTR_EARLY_READ_OUTCOME]))).toEqual(new Set(["dropped", "used"]));
    expect(points.some((p) => p.name === START_METRICS.runtimeDuration)).toBe(true);
  });
});
