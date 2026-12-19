import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { context, SpanStatusCode, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { seedOf } from "@mark1russell7/rigor-generators";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import { CATALOG, sampleValue } from "../../test/fixtures.ts";
import { EVALUATIONS } from "../../test/fixtures/modules/evaluations.ts";
import { FIXTURE_HOST, moduleRef } from "../../test/modules.ts";
import { planPage, type BlockPlan, type DrawPlan } from "../plan.ts";
import { moduleLoader, type LoaderOptions } from "./loader.ts";
import { preloadLinks } from "./preload.ts";
import { ATTR_MODULE_EXPORT, ATTR_MODULE_VERSION, DURATION_BOUNDS, LOAD_METRICS, LOAD_SPAN, RUNTIME_SCOPE } from "./telemetry.ts";

const TABLE = moduleRef("table", "1.0.0", "mountTable");
const NO_VERSION = moduleRef("chart", "9.0.0", "mountChart");

/** A loader of the fixture host that keeps a list of its imports. */
const countedLoader = (options: LoaderOptions = FIXTURE_HOST) => {
  const imports: string[] = [];
  const loader = moduleLoader({
    ...options,
    load: (url) => {
      imports.push(url);
      return options.load === undefined ? (import(/* @vite-ignore */ url) as Promise<unknown>) : options.load(url);
    },
  });
  return { loader, imports };
};

describe("the loader of a page", () => {
  it("imports one module one time for two blocks of one component", async () => {
    const value = { ...sampleValue(), blocks: { a: { view: "table.rows" }, b: { view: "table.rows" } }, layout: { row: [{ block: "a" }, { block: "b" }] } };
    const plans = planPage(value, { catalog: CATALOG }) as DrawPlan[];
    expect(plans.map((p) => p.kind)).toEqual(["draw", "draw"]);
    const { loader, imports } = countedLoader();
    const loaded = await Promise.all(plans.map((plan) => loader.load(plan)));
    const later = await loader.load(plans[0] as DrawPlan);
    expect(imports).toEqual([`${FIXTURE_HOST.base}/table@1.0.0.ts`]);
    for (const got of [...loaded, later]) {
      if (got.tag === "err") throw new Error(got.error.words);
      expect((got.value.mount as () => string)()).toBe("table 1.0.0");
    }
  });

  it("imports one module one time for two exports of it, and each version of a component one time", async () => {
    const { loader, imports } = countedLoader();
    const refs = [TABLE, moduleRef("table", "1.0.0", "mountList"), moduleRef("chart", "1", "mountChart"), moduleRef("chart", "2.0.0", "mountChart")];
    const results = await Promise.all(refs.map((ref) => loader.load(ref)));
    expect(results.map((r) => (r.tag === "ok" ? (r.value.mount as () => string)() : r.error.words))).toEqual(["table 1.0.0", "list 1.0.0", "chart 1", "chart 2.0.0"]);
    expect(imports).toHaveLength(3);
  });

  it("loads with the import of the platform when the host gives no import", async () => {
    const loader = moduleLoader(FIXTURE_HOST);
    expect(await loader.load(TABLE)).toMatchObject({ tag: "ok", value: { url: `${FIXTURE_HOST.base}/table@1.0.0.ts` } });
    expect(EVALUATIONS.get("table@1.0.0")).toBe(1);
  });

  it("gives a typed problem for a version that does not exist, with one import", async () => {
    const { loader, imports } = countedLoader();
    const [first, second] = await Promise.all([loader.load(NO_VERSION), loader.load(NO_VERSION)]);
    expect(first).toMatchObject({
      tag: "err",
      error: { kind: "import", module: NO_VERSION.module, version: "9.0.0", words: "the module /shared/chart.js, version 9.0.0, did not load" },
    });
    expect(second).toBe(first);
    expect(imports).toHaveLength(1);
    if (first.tag === "ok") throw new Error("the load gave a module");
    // The error record names the reason of the platform.
    expect(first.error.record.causes).toHaveLength(2);
    expect(first.error.record.causes[1]?.message).toContain("chart@9.0.0");
  });

  it("gives the problem with no import when the host tells that it does not serve the version", async () => {
    const { loader, imports } = countedLoader({ address: () => undefined });
    expect(await loader.load(NO_VERSION)).toMatchObject({ tag: "err", error: { kind: "version", version: "9.0.0" } });
    expect(imports).toEqual([]);
  });

  it("does not import an address outside /shared/", async () => {
    const { loader, imports } = countedLoader();
    expect(await loader.load({ module: { href: "https://evil.example/x.js", export: "mount" }, version: "1.0.0" })).toMatchObject({ tag: "err", error: { kind: "address" } });
    expect(imports).toEqual([]);
  });

  it("gives a problem for a module with a defect, and loads the other modules", async () => {
    const { loader } = countedLoader();
    const [broken, table] = await Promise.all([loader.load(moduleRef("broken", "1.0.0", "mount")), loader.load(TABLE)]);
    expect(broken).toMatchObject({ tag: "err", error: { kind: "import" } });
    expect(table.tag).toBe("ok");
  });

  it("gives each plan its own export in the problem of one shared import", async () => {
    const { loader, imports } = countedLoader();
    const other = moduleRef("chart", "9.0.0", "mountOther");
    const results = await Promise.all([loader.load(NO_VERSION), loader.load(other)]);
    expect(results.map((r) => (r.tag === "err" ? r.error.module.export : ""))).toEqual(["mountChart", "mountOther"]);
    expect(imports).toHaveLength(1);
  });

  it.each(["mountNothing", "title", "toString"])("gives a problem when the export %s is not a function of the module", async (name) => {
    const { loader } = countedLoader();
    expect(await loader.load(moduleRef("table", "1.0.0", name))).toMatchObject({ tag: "err", error: { kind: "export", words: `the module /shared/table.js, version 1.0.0, has no function ${name}` } });
  });

  it.each([undefined, null, 7])("gives a problem when the import of the host gives %s", async (value) => {
    const { loader } = countedLoader({ load: () => Promise.resolve(value) });
    expect(await loader.load(TABLE)).toMatchObject({ tag: "err", error: { kind: "export" } });
  });

  it("gives a problem when the import of the host throws at once", async () => {
    const { loader } = countedLoader({
      load: () => {
        throw new TypeError("no network");
      },
    });
    expect(await loader.load(TABLE)).toMatchObject({ tag: "err", error: { kind: "import", record: { causes: [{}, { name: "TypeError", message: "no network" }] } } });
  });

  it("makes exactly the imports of the preload links, for each page and each order of its blocks", async () => {
    const refs = fc.record({ name: fc.constantFrom("a", "b", "c"), version: fc.constantFrom("1", "1.0.0", "2.0.0+x"), exported: fc.constantFrom("mount", "other") });
    const groups = fc.array(fc.array(refs, { maxLength: 8 }), { maxLength: 4 });
    await fc.assert(
      fc.asyncProperty(groups, async (batches) => {
        const { loader, imports } = countedLoader({ load: () => Promise.resolve({ mount: () => 0, other: () => 0 }) });
        const plans: BlockPlan[] = [];
        // The blocks of a batch load at the same time. The batches load one after the other.
        for (const batch of batches) {
          const made = batch.map(({ name, version, exported }, i): DrawPlan => ({ kind: "draw", block: `${i}`, slot: [i], view: name, major: 1, props: {}, ...moduleRef(name, version, exported) }));
          plans.push(...made);
          const results = await Promise.all(made.map((plan) => loader.load(plan)));
          expect(results.every((r) => r.tag === "ok")).toBe(true);
        }
        const distinct = new Set(batches.flat().map((r) => `${r.name} ${r.version}`));
        expect(imports).toHaveLength(distinct.size);
        expect(preloadLinks(plans).map((l) => l.href)).toEqual(imports);
      }),
      { seed: seedOf("render-page: module loader"), numRuns: 100 },
    );
  });
});

describe("the telemetry of the loader", () => {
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

  it("gives one span and one duration for each import, in the trace of the page", async () => {
    const { loader } = countedLoader();
    await trace.getTracer("test").startActiveSpan("page", async (page) => {
      await Promise.all([loader.load(TABLE), loader.load(TABLE), loader.load(moduleRef("table", "1.0.0", "mountList"))]);
      page.end();
    });
    const spans = await capture.spans();
    const page = spans.find((s) => s.name === "page");
    const loads = spans.filter((s) => s.name === LOAD_SPAN);
    expect(loads).toHaveLength(1);
    expect(loads[0]?.attributes).toEqual({ "url.path": "/shared/table.js", [ATTR_MODULE_VERSION]: "1.0.0" });
    expect(loads[0]?.status.code).toBe(SpanStatusCode.UNSET);
    expect(loads[0]?.instrumentationScope.name).toBe(RUNTIME_SCOPE);
    expect(loads[0]?.parentSpanContext?.spanId).toBe(page?.spanContext().spanId);
    expect(await capture.metricPoints()).toMatchObject([{ name: LOAD_METRICS.duration, attributes: {} }]);
    expect(await capture.logRecords()).toEqual([]);
  });

  it("records the duration in seconds, with the unit, the description and the bounds of each instrument", async () => {
    const { loader } = countedLoader({ load: () => new Promise((resolve) => setTimeout(() => resolve({ mountTable: () => 0 }), 20)) });
    await loader.load(TABLE);
    await loader.load(NO_VERSION);
    // The names are a contract of the dashboards and the queries of the sink.
    expect([RUNTIME_SCOPE, LOAD_SPAN]).toEqual(["@mark1russell7/render-page/runtime", "page.module.load"]);
    const { resourceMetrics } = await capture.metricReader.collect();
    const scope = resourceMetrics.scopeMetrics.find((s) => s.scope.name === RUNTIME_SCOPE);
    const metric = (name: string) => scope?.metrics.find((m) => m.descriptor.name === name);
    const duration = metric(LOAD_METRICS.duration);
    const problems = metric(LOAD_METRICS.problems);
    expect(duration?.descriptor).toMatchObject({ unit: "s", description: "The duration of each import of a module of a page" });
    expect(problems?.descriptor).toMatchObject({ unit: "{problem}", description: "The modules of a page that the page cannot use, by the kind of the problem" });
    const point = duration?.dataPoints[0]?.value as { readonly buckets?: { readonly boundaries: readonly number[] }; readonly min?: number; readonly max?: number } | undefined;
    expect(point?.buckets?.boundaries).toEqual(DURATION_BOUNDS);
    // Each import of the fixture takes 20 ms, so each duration in seconds is from 0.01 to 5.
    expect(point?.min).toBeGreaterThanOrEqual(0.01);
    expect(point?.max).toBeLessThan(5);
  });

  it("gives a failed span, one error record and the metrics for a version that does not exist", async () => {
    const { loader } = countedLoader();
    const got = await loader.load(NO_VERSION);
    await loader.load(NO_VERSION);
    if (got.tag === "ok") throw new Error("the load gave a module");
    const spans = await capture.spans();
    expect(spans).toHaveLength(1);
    expect(spans[0]?.status.code).toBe(SpanStatusCode.ERROR);
    expect(spans[0]?.attributes).toEqual({ "url.path": "/shared/chart.js", [ATTR_MODULE_VERSION]: "9.0.0", "error.type": "import" });
    const logs = await capture.logRecords();
    expect(logs).toHaveLength(1);
    expect(logs[0]?.severityText).toBe("ERROR");
    expect(logs[0]?.attributes).toMatchObject({ "error.record.id": got.error.record.id, "error.type": "import", "url.path": "/shared/chart.js", [ATTR_MODULE_VERSION]: "9.0.0", [ATTR_MODULE_EXPORT]: "mountChart" });
    // The span, the log record and the error record of the problem name one trace.
    const { traceId, spanId } = spans[0]?.spanContext() ?? {};
    expect(logs[0]?.spanContext).toMatchObject({ traceId, spanId });
    expect(got.error.record).toMatchObject({ traceId, spanId });
    const points = await capture.metricPoints();
    expect(points.toSorted((a, b) => a.name.localeCompare(b.name)).map((p) => [p.name, p.attributes])).toEqual([
      [LOAD_METRICS.duration, { "error.type": "import" }],
      [LOAD_METRICS.problems, { "error.type": "import" }],
    ]);
  });

  it("gives an error record with no span of its own for a problem with no import", async () => {
    const { loader } = countedLoader();
    await loader.load(TABLE);
    await loader.load(moduleRef("table", "1.0.0", "mountNothing"));
    await loader.load({ module: { href: "/upload/x.js", export: "mount" }, version: "1.0.0" });
    expect((await capture.spans()).map((s) => s.status.code)).toEqual([SpanStatusCode.UNSET]);
    expect((await capture.logRecords()).map((l) => l.attributes["error.type"])).toEqual(["export", "address"]);
    const problems = (await capture.metricPoints()).filter((p) => p.name === LOAD_METRICS.problems);
    expect(problems.map((p) => p.attributes["error.type"])).toEqual(["export", "address"]);
  });

  it("links a problem with no import to the span of the caller, and does not mark that span as failed", async () => {
    const { loader } = countedLoader();
    const got = await trace.getTracer("test").startActiveSpan("page", async (page) => {
      const result = await loader.load(moduleRef("table", "1.0.0", "mountNothing"));
      page.end();
      return result;
    });
    if (got.tag === "ok") throw new Error("the load gave a module");
    const page = (await capture.spans()).find((s) => s.name === "page");
    expect(got.error.record.spanId).toBe(page?.spanContext().spanId);
    expect(page?.status.code).toBe(SpanStatusCode.UNSET);
  });

  it("gives the trace link of a failed import also in a page with no async context", async () => {
    context.disable();
    const { loader } = countedLoader();
    const got = await loader.load(NO_VERSION);
    if (got.tag === "ok") throw new Error("the load gave a module");
    expect(got.error.record.spanId).toBe((await capture.spans())[0]?.spanContext().spanId);
  });
});
