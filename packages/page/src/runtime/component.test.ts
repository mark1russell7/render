import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { context, INVALID_SPAN_CONTEXT, trace, type Tracer } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import { BARS_RECORD, BARS_SPAN, BARS_WARNING, CHARTS_CSS, CHIPS_RECORD, mountBars, mountChips, type Categories, type ChartProps, type Named } from "../../test/charts.ts";
import { FakeDocument, type FakeNode } from "../../test/dom.ts";
import { DARK, LIGHT } from "../../test/themes.ts";
import type { DrawPlan } from "../plan.ts";
import { MOUNT_SPAN } from "./block-telemetry.ts";
import { mountPlan, type ComponentInput, type ComponentMount, type MountedComponent } from "./component.ts";
import type { Mount } from "./contract.ts";
import { moduleLoader } from "./loader.ts";
import { blockMounter, type AdaptMount, type BlockProblem } from "./mount.ts";
import { ATTR_NODE_ID } from "./node-context.ts";
import { RUNTIME_SCOPE } from "./telemetry.ts";

type Chart = typeof BARS_RECORD | typeof CHIPS_RECORD;

/** This function gives the draw plan of a chart, as the plan of a page takes it from the catalog. */
const planOf = (record: Chart, data: unknown, props: ChartProps = {}): DrawPlan => ({ kind: "draw", block: record.id, slot: [0], view: record.id, major: 1, props, module: record.module, version: record.version, data });

const chartsOnly: AdaptMount = (mount, { view }) => (view.startsWith("chart.") ? mountPlan(mount, { css: CHARTS_CSS }) : mount);

/** A page with a false DOM and the module of the two charts. */
const page = (module: Readonly<Record<string, unknown>> = { mountBars, mountChips }, adapt: AdaptMount = chartsOnly) => {
  const document = new FakeDocument();
  const events: unknown[][] = [];
  const problems: BlockProblem[] = [];
  const mounter = blockMounter({
    loader: moduleLoader({ load: () => Promise.resolve(module) }),
    theme: LIGHT,
    onEvent: (...event) => void events.push(event),
    onProblem: (problem) => void problems.push(problem),
    document: document as unknown as Document,
    adapt,
  });
  const mount = async (plan: DrawPlan) => {
    const block = mounter.mount(document.body as unknown as Element, plan);
    const drew = await block.ready;
    return { block, drew, root: (block.element as unknown as FakeNode).shadowRoot! };
  };
  return { mounter, mount, events, problems };
};

/** One start of the component `kept`, with its input and its calls. */
interface Start {
  readonly input: ComponentInput;
  readonly calls: string[];
}

/** A component that keeps each start and each call. The function `during` runs in each start. */
const kept = (during: (input: ComponentInput) => void = () => undefined) => {
  const starts: Start[] = [];
  const mount: ComponentMount = (_element, input) => {
    const start: Start = { input, calls: [] };
    starts.push(start);
    during(input);
    return { update: (rows, props) => void start.calls.push(JSON.stringify([rows, props])), destroy: () => void start.calls.push("destroy") };
  };
  return { starts, module: { mountBars: mount } };
};

const ROWS: Categories = { items: [{ name: "Build", value: 12 }, { name: "Test", value: 30 }] };
const textsIn = (node: FakeNode): string[] => [node.textContent, ...node.children.flatMap(textsIn)].filter((text) => text !== "");
const drawing = (root: FakeNode): FakeNode => root.children[0]!.children[0]!;

describe("two charts of a catalog as blocks", () => {
  it("draws the bars and the chips from their records, with their style in the root", async () => {
    const { mount, problems } = page();
    const bars = await mount(planOf(BARS_RECORD, ROWS, { label: "Jobs" }));
    const chips = await mount(planOf(CHIPS_RECORD, { rows: [{ name: "red" }, { name: "blue" }] }));
    expect([bars.drew, chips.drew, problems]).toEqual([true, true, []]);
    expect(textsIn(bars.root)).toEqual(["Build 12", "Test 30"]);
    expect(textsIn(chips.root)).toEqual(["red", "blue"]);
    expect(drawing(bars.root).attributes).toEqual(new Map([["data-theme", "light"], ["aria-label", "Jobs"]]));
    for (const { root } of [bars, chips]) expect(root.adoptedStyleSheets.map((sheet) => sheet.text)).toContain(CHARTS_CSS);
    // The two blocks share one style sheet.
    expect(bars.root.adoptedStyleSheets[1]).toBe(chips.root.adoptedStyleSheets[1]);
  });

  it("gives an event of a chart to the page, with the key of its block", async () => {
    const { mount, events } = page();
    const { root } = await mount(planOf(BARS_RECORD, ROWS));
    drawing(root).children[1]!.dispatch("click", {});
    expect(events).toEqual([["chart.bars", "pick", { names: ["Test"] }]]);
  });

  it("updates a chart in its place, and removes it at the unmount", async () => {
    const { mount } = page();
    const { block, root } = await mount(planOf(BARS_RECORD, ROWS, { label: "Jobs" }));
    const figure = drawing(root);
    block.update(planOf(BARS_RECORD, { items: [{ name: "Docs", value: 7 }] }, { label: "Steps" }));
    expect(drawing(root)).toBe(figure);
    expect([textsIn(root), figure.attributes.get("aria-label")]).toEqual([["Docs 7"], "Steps"]);
    block.unmount();
    expect(textsIn(root)).toEqual([]);
  });

  it("fits the types of the charts, with the props and the rows of each one", () => {
    const mounts: readonly [Mount<ChartProps, Categories>, Mount<ChartProps, Named>] = [mountPlan(mountBars), mountPlan(mountChips, { css: CHARTS_CSS })];
    expect(mounts).toHaveLength(2);
  });

  it("keeps a module with the contract of the runtime when the adapter gives it back", async () => {
    const own: Mount = (root) => {
      root.append(root.ownerDocument.createElement("output"));
      return { update: () => undefined, unmount: () => undefined };
    };
    const { mount } = page({ mountBars: own });
    const { drew, root } = await mount({ ...planOf(BARS_RECORD, ROWS), view: "field.text" });
    expect([drew, root.children.map((child) => child.tag)]).toEqual([true, ["output"]]);
  });
});

describe("the calls of a component", () => {
  it("gives the rows, the props and the scheme at the mount", async () => {
    const { starts, module } = kept();
    await page(module).mount(planOf(BARS_RECORD, ROWS, { limit: 1 }));
    expect(starts).toHaveLength(1);
    expect(starts[0]?.input).toMatchObject({ rows: ROWS, props: { limit: 1 }, theme: "light" });
    expect(starts[0]?.calls).toEqual([]);
  });

  it("gives no update for new tokens of the same scheme", async () => {
    const { starts, module } = kept();
    const { mounter, mount } = page(module);
    await mount(planOf(BARS_RECORD, ROWS));
    mounter.setTheme({ ...LIGHT, tokens: DARK.tokens });
    expect(starts.map((start) => start.calls)).toEqual([[]]);
  });

  it("starts the component again for a new scheme, with the last facts, and drops the events of the old start", async () => {
    const { starts, module } = kept();
    const { mounter, mount, events } = page(module);
    const { block, root } = await mount(planOf(BARS_RECORD, ROWS));
    const rows = { items: [] };
    block.update(planOf(BARS_RECORD, rows, { limit: 3 }));
    mounter.setTheme(DARK);
    expect(starts.map((start) => start.calls)).toEqual([[JSON.stringify([rows, { limit: 3 }]), "destroy"], []]);
    expect(starts[1]?.input).toMatchObject({ rows, props: { limit: 3 }, theme: "dark" });
    expect(root.children).toHaveLength(1);
    starts[0]?.input.emit("pick", "old");
    starts[1]?.input.emit("pick", "new");
    expect(events).toEqual([["chart.bars", "pick", "new"]]);
  });

  it("destroys the component one time, and its events do nothing after that", async () => {
    const { starts, module } = kept();
    const { mount, events } = page(module);
    const { block } = await mount(planOf(BARS_RECORD, ROWS));
    block.unmount();
    block.unmount();
    starts[0]?.input.emit("pick");
    expect([starts[0]?.calls, events]).toEqual([["destroy"], []]);
  });
});

describe("a call that comes while the component runs", () => {
  const rootOf = () => {
    const document = new FakeDocument();
    return document.createElement("div").attachShadow() as unknown as ShadowRoot;
  };
  const input = { props: {}, data: 0, theme: LIGHT, announce: () => undefined, addStyle: () => undefined };

  it("shows the newest facts after the update that asked for them", () => {
    const seen: unknown[] = [];
    let mounted: ReturnType<Mount> | undefined;
    const component: ComponentMount = (_element, { emit }) => ({
      update(rows) {
        seen.push(`start ${String(rows)}`);
        if (rows === 1) emit("more");
        seen.push(`end ${String(rows)}`);
      },
      destroy: () => undefined,
    });
    mounted = mountPlan(component)(rootOf(), { ...input, emit: () => mounted?.update({ props: {}, data: 2, theme: LIGHT }) });
    mounted.update({ props: {}, data: 1, theme: LIGHT });
    expect(seen).toEqual(["start 1", "end 1", "start 2", "end 2"]);
  });

  it("destroys a component one time when an event of its second start unmounts the block", () => {
    const destroy = vi.fn<() => void>();
    let mounted: ReturnType<Mount> | undefined;
    const component: ComponentMount = (_element, { emit, theme }) => {
      if (theme === "dark") emit("close");
      return { update: () => undefined, destroy };
    };
    mounted = mountPlan(component)(rootOf(), { ...input, emit: () => mounted?.unmount() });
    mounted.update({ props: {}, data: 0, theme: DARK });
    // One call is for the first start, and one is for the second.
    expect(destroy).toHaveBeenCalledTimes(2);
  });
});

describe("a component that fails", () => {
  it.each<readonly [string, () => unknown, string]>([
    ["throws", () => { throw new Error("no canvas"); }, "the mount of the block chart.bars failed"],
    ["gives no destroy function", () => ({ update: () => undefined }), "the mount of the block chart.bars failed"],
    ["gives nothing", () => undefined, "the mount of the block chart.bars failed"],
  ])("shows the fallback of the block when it %s", async (_name, component, words) => {
    const { mount, problems } = page({ mountBars: component });
    const { drew, root } = await mount(planOf(BARS_RECORD, ROWS));
    expect(drew).toBe(false);
    expect(problems.map(({ kind, words: said }) => [kind, said])).toEqual([["mount", words]]);
    expect(textsIn(root)).not.toEqual([]);
  });

  it("shows the fallback when the update throws, and destroys the component", async () => {
    const destroy = vi.fn<() => void>();
    const broken = (): MountedComponent => ({
      update() {
        throw new Error("no scale");
      },
      destroy,
    });
    const { mount, problems } = page({ mountBars: broken });
    const { block } = await mount(planOf(BARS_RECORD, ROWS));
    block.update(planOf(BARS_RECORD, { items: [] }));
    expect(problems.map(({ kind }) => kind)).toEqual(["update"]);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("sends no event of a start that threw", async () => {
    let emit: ComponentInput["emit"] | undefined;
    const { mount, events } = page({
      mountBars: (_element: unknown, input: ComponentInput) => {
        emit = input.emit;
        throw new Error("no canvas");
      },
    });
    await mount(planOf(BARS_RECORD, ROWS));
    emit?.("pick");
    expect(events).toEqual([]);
  });

  it("is a problem of the block when the adapter throws", async () => {
    const { mount, problems } = page(undefined, () => {
      throw new Error("no adapter");
    });
    await mount(planOf(BARS_RECORD, ROWS));
    expect(problems.map(({ kind }) => kind)).toEqual(["mount"]);
  });
});

describe("the telemetry of a component", () => {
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

  it("records the span and the warning of a chart in the scope of the runtime and the trace of the mount", async () => {
    await page().mount(planOf(BARS_RECORD, ROWS, { label: "Jobs", limit: 1 }));
    const spans = await capture.spans();
    const [bars, block] = [BARS_SPAN, MOUNT_SPAN].map((name) => spans.find((span) => span.name === name));
    expect(bars?.instrumentationScope.name).toBe(RUNTIME_SCOPE);
    expect(bars?.parentSpanContext?.spanId).toBe(block?.spanContext().spanId);
    const logs = await capture.logRecords();
    expect(logs.map((log) => [log.body, log.attributes["label"], log.instrumentationScope.name])).toEqual([[BARS_WARNING, "Jobs", RUNTIME_SCOPE]]);
  });

  it("gives the logger and the telemetry of the host in the place of the defaults", async () => {
    const warn = vi.fn<(message: string) => void>();
    const startSpan = vi.fn<Tracer["startSpan"]>(() => trace.wrapSpanContext(INVALID_SPAN_CONTEXT));
    const telemetry = { tracer: { startSpan } as unknown as Tracer };
    const { starts, module } = kept(({ logger }) => logger?.warn("w", {}));
    await page(module, (mount) => mountPlan(mount, { logger: { warn }, telemetry })).mount(planOf(BARS_RECORD, ROWS));
    expect(warn).toHaveBeenCalledWith("w", { [ATTR_NODE_ID]: "page/chart.bars" });
    // A component starts a span after the mount, for example in a timer. The span still has the node.
    starts[0]?.input.telemetry?.tracer?.startSpan("late");
    expect(startSpan.mock.calls[0]?.slice(0, 2)).toEqual(["late", { attributes: { [ATTR_NODE_ID]: "page/chart.bars" } }]);
    expect(starts[0]?.input.telemetry).not.toHaveProperty("meter");
  });

  it("gives the parts of the host as they are when the runtime gives no node", () => {
    const { starts, module } = kept();
    const logger = { warn: () => undefined };
    const telemetry = {};
    const root = { ownerDocument: new FakeDocument(), append: () => undefined } as unknown as ShadowRoot;
    mountPlan(module.mountBars, { logger, telemetry })(root, { props: {}, theme: LIGHT, emit: () => undefined, announce: () => undefined, addStyle: () => undefined });
    expect([starts[0]?.input.logger, starts[0]?.input.telemetry]).toEqual([logger, telemetry]);
    expect(starts[0]?.input.logger).toBe(logger);
  });
});
