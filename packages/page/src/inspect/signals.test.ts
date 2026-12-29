import { seedOf } from "@mark1russell7/rigor-generators";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import { logs, metrics, ROOT_CONTEXT, trace } from "@opentelemetry/api";
import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ATTR_NODE_ID, nodeContext } from "../runtime/node-context.ts";
import { nodeSignals, type NodeSignals } from "./signals.ts";

const A = "page/a";
const B = "page/b";

describe("the records of the nodes", () => {
  let signals: NodeSignals;
  let capture: OwnSdkTelemetryCapture;
  let unregister: () => void;
  beforeEach(() => {
    signals = nodeSignals({ limit: 2, nodes: 3, metrics: 2 });
    capture = captureTelemetry({ spanProcessors: [signals.spanProcessor], logProcessors: [signals.logProcessor] });
    unregister = capture.register();
    metrics.disable();
    metrics.setGlobalMeterProvider(signals.meterProvider(capture.meterProvider));
  });
  afterEach(async () => {
    unregister();
    await capture.shutdown();
  });

  const span = (name: string, node?: string, from = ROOT_CONTEXT): void => trace.getTracer("t").startSpan(name, node === undefined ? {} : { attributes: { [ATTR_NODE_ID]: node } }, from).end();
  const log = (body: string, node?: string, from = ROOT_CONTEXT): void => logs.getLogger("t").emit({ body, context: from, ...(node === undefined ? {} : { attributes: { [ATTR_NODE_ID]: node } }) });
  const spansOf = (node: string): string[] => signals.of(node).spans.map((s) => s.name);
  const logsOf = (node: string): string[] => signals.of(node).logs.map((l) => l.body);

  it("takes the node of a span and a log record from the attribute, and then from the context", () => {
    span("by attribute", A);
    span("by context", undefined, nodeContext(A, ROOT_CONTEXT));
    span("attribute first", B, nodeContext(A, ROOT_CONTEXT));
    span("no node");
    log("by attribute", A);
    log("by context", undefined, nodeContext(A, ROOT_CONTEXT));
    log("attribute first", B, nodeContext(A, ROOT_CONTEXT));
    log("no node");
    expect([spansOf(A), logsOf(A)]).toEqual([["by attribute", "by context"], ["by attribute", "by context"]]);
    expect([spansOf(B), logsOf(B)]).toEqual([["attribute first"], ["attribute first"]]);
  });

  it("takes an id that the span gets after its start, and it ignores an id that is not text", () => {
    const late = trace.getTracer("t").startSpan("late", {}, ROOT_CONTEXT);
    late.setAttribute(ATTR_NODE_ID, A);
    late.end();
    trace.getTracer("t").startSpan("a number", { attributes: { [ATTR_NODE_ID]: 1 } }, ROOT_CONTEXT).end();
    expect([spansOf(A), spansOf("1")]).toEqual([["late"], []]);
  });

  it("gives empty lists for a node with no record", () => {
    expect(signals.of("page/none")).toEqual({ spans: [], logs: [], metrics: [] });
  });

  it("counts the measurements of a node by instrument and attributes, and adds no id to the metric", async () => {
    const meter = metrics.getMeter("t");
    const jobs = meter.createCounter("jobs", { unit: "{job}" });
    jobs.add(2, { x: 1, y: 2 }, nodeContext(A, ROOT_CONTEXT));
    jobs.add(3, { y: 2, x: 1 }, nodeContext(A, ROOT_CONTEXT));
    jobs.add(10, { x: 1, y: 2 }, nodeContext(B, ROOT_CONTEXT));
    jobs.add(100, { x: 1, y: 2 }, ROOT_CONTEXT);
    meter.createGauge("level").record(7, undefined, nodeContext(A, ROOT_CONTEXT));
    expect(signals.of(A).metrics).toEqual([
      { name: "jobs", kind: "counter", unit: "{job}", attributes: { x: 1, y: 2 }, count: 2, sum: 5, last: 3 },
      { name: "level", kind: "gauge", unit: "", attributes: {}, count: 1, sum: 7, last: 7 },
    ]);
    expect(signals.of(B).metrics).toMatchObject([{ name: "jobs", count: 1, sum: 10 }]);
    // The meter provider of the host gets each measurement one time, with the attributes of the caller only.
    expect(await capture.metricPoints()).toMatchObject([{ name: "jobs", attributes: { x: 1, y: 2 } }, { name: "level", attributes: {} }]);
  });

  it("keeps the newest metric rows of a node", () => {
    const meter = metrics.getMeter("t");
    for (const name of ["one", "two", "one", "three"]) meter.createCounter(name).add(1, {}, nodeContext(A, ROOT_CONTEXT));
    expect(signals.of(A).metrics.map((m) => [m.name, m.count])).toEqual([["one", 2], ["three", 1]]);
  });

  it("keeps the last records of the newest nodes, for each order of the records", async () => {
    await fc.assert(
      fc.property(fc.array(fc.nat({ max: 5 }), { maxLength: 40 }), (order) => {
        const store = nodeSignals({ limit: 2, nodes: 3 });
        order.forEach((n, i) => store.logProcessor.onEmit({ body: String(i), hrTime: [i, 0] }, nodeContext(`page/${n}`, ROOT_CONTEXT)));
        // The model: the three nodes with the newest record, and the last two records of each one while it stays.
        const model = new Map<number, string[]>();
        order.forEach((n, i) => {
          const next = [...(model.get(n) ?? []), String(i)].slice(-2);
          model.delete(n);
          model.set(n, next);
          if (model.size > 3) model.delete([...model.keys()][0]!);
        });
        for (const n of [0, 1, 2, 3, 4, 5]) expect(store.of(`page/${n}`).logs.map((l) => l.body)).toEqual(model.get(n) ?? []);
      }),
      { seed: seedOf("render-page: node signals"), numRuns: 100 },
    );
  });

  it.each([{ limit: 0 }, { nodes: 1.5 }, { metrics: -1 }])("refuses the option %o", (options) => {
    expect(() => nodeSignals(options)).toThrow(RangeError);
  });

  it("has processors that the SDK can flush and stop", async () => {
    await expect(Promise.all([signals.spanProcessor.forceFlush(), signals.spanProcessor.shutdown(), signals.logProcessor.forceFlush(), signals.logProcessor.shutdown()])).resolves.toHaveLength(4);
  });
});
