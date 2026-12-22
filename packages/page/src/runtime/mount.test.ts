import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { context, SpanStatusCode, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { seedOf } from "@mark1russell7/rigor-generators";
import { asyncStep, runModelAsync } from "@mark1russell7/rigor-testkit/model";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import { countNodes, FakeDocument, type FakeNode } from "../../test/dom.ts";
import { moduleRef } from "../../test/modules.ts";
import { DARK, LIGHT } from "../../test/themes.ts";
import type { DrawPlan } from "../plan.ts";
import { ATTR_BLOCK_ID, ATTR_BLOCK_VIEW, ATTR_MOUNT_CANCELLED, ATTR_UPDATE_REASON, BLOCK_METRICS, MOUNT_SPAN, UPDATE_SPAN } from "./block-telemetry.ts";
import type { Mount, MountInput, Theme, ViewInput } from "./contract.ts";
import { moduleLoader } from "./loader.ts";
import { BLOCK_ATTRIBUTE, blockMounter, type BlockProblem, type MounterOptions } from "./mount.ts";
import { ATTR_NODE_ID, nodeContext, nodeIdOf } from "./node-context.ts";
import { ATTR_MODULE_EXPORT, ATTR_MODULE_VERSION, LOAD_SPAN } from "./telemetry.ts";

const plan = (block: string, props: unknown = {}, rest: Partial<DrawPlan> = {}): DrawPlan => ({ kind: "draw", block, slot: [0], view: "gauge.level", major: 1, props, ...moduleRef("gauge", "1.0.0", "mount"), ...rest });

/** The calls of one fixture component. */
interface Calls {
  readonly root: FakeNode;
  readonly input: MountInput;
  readonly updates: ViewInput[];
  unmounts: number;
}

/** A page with a false DOM, whose one module is the mount function `component`. The default component keeps its calls. */
const page = (options: { readonly component?: Mount; readonly load?: () => Promise<unknown>; readonly onEvent?: MounterOptions["onEvent"]; readonly live?: MounterOptions["live"] } = {}) => {
  const document = new FakeDocument();
  const calls: Calls[] = [];
  const events: unknown[][] = [];
  const problems: BlockProblem[] = [];
  const keep: Mount = (root, input) => {
    const call: Calls = { root: root as unknown as FakeNode, input, updates: [], unmounts: 0 };
    calls.push(call);
    call.root.append(document.createElement("p"));
    return { update: (next) => void call.updates.push(next), unmount: () => void (call.unmounts += 1) };
  };
  const mounter = blockMounter({
    loader: moduleLoader({ load: options.load ?? (() => Promise.resolve({ mount: options.component ?? keep })) }),
    theme: LIGHT,
    onEvent: options.onEvent ?? ((...event) => void events.push(event)),
    onProblem: (problem) => void problems.push(problem),
    document: document as unknown as Document,
    ...(options.live === undefined ? {} : { live: options.live }),
  });
  const mount = (p: DrawPlan) => mounter.mount(document.body as unknown as Element, p);
  return { document, mounter, mount, keep, calls, events, problems };
};

const only = <T>(values: readonly T[]): T => {
  expect(values).toHaveLength(1);
  return values[0] as T;
};

describe("the mount of a block", () => {
  it("makes the shadow root and gives it to the module with the props, the data and the theme", async () => {
    const { document, mount, calls, problems } = page();
    const rows = { rows: [{ id: "a" }] };
    const block = mount(plan("b", { max: 10 }, { data: rows }));
    // The host element is in the page at once, so the blocks keep their order when the modules load in another order.
    expect(document.body.children).toEqual([block.element]);
    expect(await block.ready).toBe(true);
    const call = only(calls);
    const host = only(document.body.children);
    expect(host.attributes.get(BLOCK_ATTRIBUTE)).toBe("b");
    expect(call.root).toBe(host.shadowRoot);
    expect(call.input).toMatchObject({ props: { max: 10 }, data: rows, theme: LIGHT });
    expect(problems).toEqual([]);
  });

  it("gives no data field to a block with no data", async () => {
    const { mount, calls } = page();
    await mount(plan("b")).ready;
    expect(only(calls).input).not.toHaveProperty("data");
  });

  it("leaves no node after an unmount, and stops the module one time", async () => {
    const { document, mount, calls } = page();
    const before = countNodes(document.body);
    const block = mount(plan("b"));
    await block.ready;
    expect(countNodes(document.body)).toBe(before + 3);
    block.unmount();
    block.unmount();
    expect(countNodes(document.body)).toBe(before);
    expect(only(calls).unmounts).toBe(1);
  });

  it("mounts two blocks of one module in two roots, and the unmount of one keeps the other", async () => {
    const { document, mount, calls } = page();
    const [a, b] = [mount(plan("a")), mount(plan("b"))];
    await Promise.all([a.ready, b.ready]);
    expect(calls[0]?.root).not.toBe(calls[1]?.root);
    a.unmount();
    expect(document.body.children).toEqual([b.element]);
    expect(calls.map((c) => c.unmounts)).toEqual([1, 0]);
  });

  it("does not write the style sheets of a new root again at the first draw", async () => {
    const { mount, calls } = page();
    const block = mount(plan("b"));
    const root = (block.element as unknown as FakeNode).shadowRoot!;
    const sheets = [...root.adoptedStyleSheets];
    expect([root.sheetWrites, sheets.length]).toEqual([1, 1]);
    await block.ready;
    expect([root.sheetWrites, root.adoptedStyleSheets]).toEqual([1, sheets]);
    only(calls).input.addStyle("p { color: red; }");
    expect(root.sheetWrites).toBe(2);
  });

  it("does not start the module when the host unmounts the block before the end of the load", async () => {
    const { document, mount, calls, problems } = page();
    const block = mount(plan("b"));
    block.unmount();
    expect(await block.ready).toBe(false);
    expect([calls, problems, document.body.children]).toEqual([[], [], []]);
  });

  it("mounts with the plan and the theme of the end of the load, with no update", async () => {
    const { mounter, mount, calls } = page();
    const block = mount(plan("b", { max: 1 }));
    block.update(plan("b", { max: 2 }));
    mounter.setTheme(DARK);
    await block.ready;
    expect(only(calls).input).toMatchObject({ props: { max: 2 }, theme: DARK });
    expect(only(calls).updates).toEqual([]);
  });
});

describe("the update of a block", () => {
  it("gives a theme change to each block as one update, with no new mount and the same root", async () => {
    const { document, mounter, mount, calls } = page();
    const blocks = [mount(plan("a", { max: 1 })), mount(plan("b", { max: 2 }))];
    await Promise.all(blocks.map((b) => b.ready));
    const roots = document.body.children.map((c) => c.shadowRoot);
    mounter.setTheme(DARK);
    expect(calls).toHaveLength(2);
    expect(calls.map((c) => c.updates)).toEqual([[{ props: { max: 1 }, theme: DARK }], [{ props: { max: 2 }, theme: DARK }]]);
    expect(calls.map((c) => c.unmounts)).toEqual([0, 0]);
    expect(document.body.children.map((c) => c.shadowRoot)).toEqual(roots);
  });

  it("gives no update for a theme with the same values", async () => {
    const { mounter, mount, calls } = page();
    await mount(plan("b")).ready;
    mounter.setTheme({ scheme: "light", tokens: { ...LIGHT.tokens } });
    expect(only(calls).updates).toEqual([]);
  });

  it("gives a new plan as one update, and the same plan as none", async () => {
    const { mount, calls } = page();
    const block = mount(plan("b", { max: 1 }));
    await block.ready;
    const next = plan("b", { max: 2 }, { data: { rows: [] } });
    block.update(next);
    block.update(next);
    expect(only(calls).updates).toEqual([{ props: { max: 2 }, data: { rows: [] }, theme: LIGHT }]);
  });

  it("gives no update after the unmount", async () => {
    const { mounter, mount, calls } = page();
    const block = mount(plan("b"));
    await block.ready;
    block.unmount();
    block.update(plan("b", { max: 2 }));
    mounter.setTheme(DARK);
    expect(only(calls).updates).toEqual([]);
  });

  it("refuses a plan of another module, and keeps the block", async () => {
    const { mount, calls, problems } = page();
    const block = mount(plan("b"));
    await block.ready;
    for (const other of [moduleRef("gauge", "2.0.0", "mount"), moduleRef("chart", "1.0.0", "mount"), moduleRef("gauge", "1.0.0", "mountSmall")]) block.update(plan("b", {}, other));
    expect(problems.map((p) => p.kind)).toEqual(["module", "module", "module"]);
    expect(only(calls)).toMatchObject({ updates: [], unmounts: 0 });
  });
});

describe("the style of a block", () => {
  it("stops the CSS motion of each block under the reduced motion setting, and a change of the setting is one update", async () => {
    const { document, mount, mounter, calls } = page();
    await mount(plan("b")).ready;
    const sheet = () => document.sheets[0]?.text ?? "";
    // With no motion in the theme, the setting of the system stops the motion.
    expect(sheet()).toContain("@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.001ms !important;");
    mounter.setTheme({ ...LIGHT, motion: "reduce" });
    expect(sheet()).toMatch(/^:host \{ display: block; \} \*, \*::before, \*::after \{ animation-duration/u);
    expect(only(calls).updates.map((u) => u.theme.motion)).toEqual(["reduce"]);
    mounter.setTheme({ ...LIGHT, motion: "reduce" });
    expect(only(calls).updates).toHaveLength(1);
  });

  it("shares one theme sheet and one sheet for each style text between the blocks of a page", async () => {
    const css = "p { color: var(--ink); }";
    const { document, mounter, mount, calls } = page();
    await Promise.all([mount(plan("a")).ready, mount(plan("b")).ready]);
    for (const { input } of calls) {
      input.addStyle(css);
      input.addStyle(css);
    }
    const [theme, style] = document.sheets;
    expect(document.sheets).toHaveLength(2);
    expect(calls.map((c) => c.root.adoptedStyleSheets)).toEqual([[theme, style], [theme, style]]);
    expect(style?.text).toBe(css);
    mounter.setTheme(DARK);
    // One write of the shared sheet changes the colors of each block. The style of the module stays.
    expect([theme?.writes, style?.writes]).toEqual([2, 1]);
  });

  it("writes the scheme and each token of the theme, and a value cannot add a rule", () => {
    const { document, mounter } = page();
    const values = () => Object.fromEntries(document.sheets[0]?.cssRules[0]?.style.values ?? []);
    expect(values()).toEqual({ "color-scheme": "light", ...LIGHT.tokens });
    mounter.setTheme({ scheme: "dark", tokens: { ...DARK.tokens, "--own": "red; } p { color: red" } });
    expect(values()).toEqual({ "color-scheme": "dark", ...DARK.tokens });
    // A token that the new theme lacks goes.
    mounter.setTheme({ scheme: "dark", tokens: { ...DARK.tokens, "--own": "red" } });
    mounter.setTheme(DARK);
    expect(values()).not.toHaveProperty("--own");
  });
});

describe("the events of a block", () => {
  it("gives each event to the host with the key of the block, until the unmount", async () => {
    const { mount, calls, events } = page();
    const block = mount(plan("b"));
    await block.ready;
    const { emit } = only(calls).input;
    emit("pick", { id: "a" });
    emit("clear");
    block.unmount();
    emit("pick", { id: "late" });
    expect(events).toEqual([["b", "pick", { id: "a" }], ["b", "clear", undefined]]);
  });

  it("gives the words of a block to the live region of the page, until the unmount", async () => {
    const said: string[] = [];
    const priorities: unknown[] = [];
    const { mount, calls } = page({ live: { announce: (words, priority) => void (said.push(words), priorities.push(priority)) } });
    const block = mount(plan("b"));
    await block.ready;
    const { announce } = only(calls).input;
    announce("The load is 7.");
    announce("The read failed.", "error");
    block.unmount();
    announce("late");
    expect(said).toEqual(["The load is 7.", "The read failed."]);
    expect(priorities).toEqual([undefined, "error"]);
  });

  it("ignores the words of a block on a page with no live region", async () => {
    const { mount, calls, problems } = page();
    await mount(plan("b")).ready;
    expect(() => only(calls).input.announce("The load is 7.")).not.toThrow();
    expect(problems).toEqual([]);
  });

  it("draws the plan and the theme that the host set during the mount", async () => {
    const component: Mount = (root, input) => {
      input.emit("start");
      return made.keep(root, input);
    };
    const made = page({
      component,
      onEvent: () => {
        block.update(plan("b", { max: 2 }));
        made.mounter.setTheme(DARK);
      },
    });
    const block = made.mount(plan("b", { max: 1 }));
    expect(await block.ready).toBe(true);
    expect(only(made.calls).input).toMatchObject({ props: { max: 1 }, theme: LIGHT });
    expect(only(made.calls).updates).toEqual([{ props: { max: 2 }, theme: DARK }]);
  });

  it("stops the module when the host unmounts the block during the mount", async () => {
    const component: Mount = (root, input) => {
      input.emit("start");
      return made.keep(root, input);
    };
    const made = page({ component, onEvent: () => block.unmount() });
    const block = made.mount(plan("b"));
    expect(await block.ready).toBe(false);
    expect(only(made.calls).unmounts).toBe(1);
    expect(made.document.body.children).toEqual([]);
  });
});

describe("the problems of a block", () => {
  const THROWS = (): never => {
    throw new TypeError("the module has a defect");
  };

  /** The nodes of the root of each block. */
  const drawn = (document: FakeDocument) => document.body.children.map((c) => c.shadowRoot?.children.map((n) => [n.attributes.get("part"), n.textContent]));

  it("gives the problem of the loader, and names the missing part in the block", async () => {
    const { document, mount, problems } = page({ load: () => Promise.reject(new Error("no network")) });
    expect(await mount(plan("b")).ready).toBe(false);
    expect(only(problems)).toMatchObject({ kind: "import", block: "b", version: "1.0.0", record: { causes: [{}, { message: "no network" }] } });
    expect(drawn(document)).toEqual([[["missing", "The part gauge.level is missing: the module /shared/gauge.js, version 1.0.0, did not load (no network)."]]]);
  });

  it.each<[string, Mount]>([
    ["throws", THROWS],
    ["gives nothing", (() => undefined) as unknown as Mount],
    ["gives no unmount", (() => ({ update: () => undefined })) as unknown as Mount],
    ["gives no update", (() => ({ unmount: () => undefined })) as unknown as Mount],
    ["is an async function", (() => Promise.resolve({ update: () => undefined, unmount: () => undefined })) as unknown as Mount],
  ])("gives a problem for a mount function that %s, and names the missing part in the block", async (_, component) => {
    const { document, mounter, mount, problems } = page({ component });
    const block = mount(plan("b"));
    expect(await block.ready).toBe(false);
    expect(only(problems)).toMatchObject({ kind: "mount", block: "b" });
    expect(drawn(document)).toEqual([[["missing", expect.stringMatching(/^The part gauge\.level is missing: the mount of the block b /u)]]]);
    mounter.setTheme(DARK);
    block.unmount();
    expect(document.body.children).toEqual([]);
    block.update(plan("b", { max: 2 }));
    expect(problems).toHaveLength(1);
  });

  it("stops a block whose update threw, updates the other blocks, and mounts the next plan", async () => {
    const calls = { mounts: 0, updates: 0, unmounts: 0 };
    const component: Mount = () => {
      calls.mounts += 1;
      return {
        update: ({ props }) => {
          calls.updates += 1;
          if ((props as { readonly bad?: boolean }).bad === true) THROWS();
        },
        unmount: () => void (calls.unmounts += 1),
      };
    };
    const { document, mounter, mount, problems } = page({ component });
    const blocks = [mount(plan("a", { bad: true })), mount(plan("b"))];
    await Promise.all(blocks.map((b) => b.ready));
    mounter.setTheme(DARK);
    expect(calls).toEqual({ mounts: 2, updates: 2, unmounts: 1 });
    expect(only(problems)).toMatchObject({ kind: "update", block: "a", record: { causes: [{}, { name: "TypeError" }] } });
    expect(drawn(document)).toEqual([[["missing", "The part gauge.level is missing: the update of the block a failed (the module has a defect)."]], []]);
    blocks[0]?.update(plan("a", {}));
    expect(calls).toEqual({ mounts: 3, updates: 2, unmounts: 1 });
    expect(drawn(document)).toEqual([[], []]);
    expect(problems).toHaveLength(1);
    expect(document.body.children).toHaveLength(2);
  });

  it("removes a block whose unmount threw", async () => {
    const { document, mount, problems } = page({ component: () => ({ update: () => undefined, unmount: THROWS }) });
    const block = mount(plan("b"));
    await block.ready;
    block.unmount();
    expect(document.body.children).toEqual([]);
    expect(only(problems)).toMatchObject({ kind: "unmount", block: "b" });
  });

  it("refuses a document with no window", () => {
    const options = { loader: moduleLoader(), theme: LIGHT, onEvent: () => undefined, onProblem: () => undefined };
    expect(() => blockMounter({ ...options, document: { defaultView: null } as unknown as Document })).toThrow("no window");
  });
});

describe("each order of the steps of a page", () => {
  it("mounts each block one time, gives each change as one update, and leaves no node", async () => {
    interface Model {
      theme: Theme;
      readonly blocks: { state: "loading" | "mounted" | "gone"; started: boolean; n: number; updates: number }[];
    }
    interface Sut extends ReturnType<typeof page> {
      readonly handles: ReturnType<ReturnType<typeof page>["mount"]>[];
      readonly loads: (() => void)[];
    }
    const pick = fc.nat({ max: 5 });
    const propsOf = (i: number, n: number) => ({ i, n });
    await runModelAsync<Sut, Model>({
      create: () => {
        const loads: (() => void)[] = [];
        const made: ReturnType<typeof page> = page({ load: () => new Promise((resolve) => loads.push(() => resolve({ mount: made.keep }))) });
        return { sut: { ...made, handles: [], loads }, model: { theme: LIGHT, blocks: [] } };
      },
      steps: fc.oneof(
        fc.constant(
          asyncStep<Sut, Model>("mount", (sut, model) => {
            const i = model.blocks.length;
            // Each block has its own module, so the steps can end the loads in each order.
            sut.handles.push(sut.mount(plan(`${i}`, propsOf(i, 0), moduleRef(`m${i}`, "1.0.0", "mount"))));
            model.blocks.push({ state: "loading", started: false, n: 0, updates: 0 });
          }),
        ),
        pick.map((i) =>
          asyncStep<Sut, Model>(`end the load of ${i}`, async (sut, model) => {
            const block = model.blocks[i];
            if (block === undefined) return;
            sut.loads[i]?.();
            await sut.handles[i]?.ready;
            if (block.state === "loading") Object.assign(block, { state: "mounted", started: true });
          }),
        ),
        fc.tuple(pick, fc.nat({ max: 3 })).map(([i, n]) =>
          asyncStep<Sut, Model>(`update ${i} to ${n}`, (sut, model) => {
            const block = model.blocks[i];
            sut.handles[i]?.update(plan(`${i}`, propsOf(i, n), moduleRef(`m${i}`, "1.0.0", "mount")));
            if (block === undefined || block.state === "gone") return;
            block.n = n;
            if (block.state === "mounted") block.updates += 1;
          }),
        ),
        fc.constantFrom(LIGHT, DARK).map((theme) =>
          asyncStep<Sut, Model>(`theme ${theme.scheme}`, (sut, model) => {
            sut.mounter.setTheme(theme);
            if (model.theme === theme) return;
            model.theme = theme;
            for (const block of model.blocks) if (block.state === "mounted") block.updates += 1;
          }),
        ),
        pick.map((i) =>
          asyncStep<Sut, Model>(`unmount ${i}`, (sut, model) => {
            sut.handles[i]?.unmount();
            const block = model.blocks[i];
            if (block !== undefined) block.state = "gone";
          }),
        ),
      ),
      check: (sut, model) => {
        expect(sut.problems).toEqual([]);
        expect(sut.document.body.children).toEqual(sut.handles.filter((_, i) => model.blocks[i]?.state !== "gone").map((h) => h.element));
        // One call for each block that started: no block mounts two times.
        expect(sut.calls).toHaveLength(model.blocks.filter((b) => b.started).length);
        const found = model.blocks.map((_, i) => sut.calls.find((c) => (c.input.props as { readonly i: number }).i === i));
        expect(found.map((c) => c && [c.updates.length, c.unmounts])).toEqual(model.blocks.map((b) => (b.started ? [b.updates, b.state === "gone" ? 1 : 0] : undefined)));
        // Each mounted block shows the last plan and the theme of the page.
        const shown = found.filter((_, i) => model.blocks[i]?.state === "mounted").map((c) => c?.updates.at(-1) ?? c?.input);
        expect(shown.map((v) => [v?.props, v?.theme])).toEqual(model.blocks.flatMap((b, i) => (b.state === "mounted" ? [[propsOf(i, b.n), model.theme]] : [])));
      },
      maxSteps: 40,
      numRuns: 100,
      parameters: { seed: seedOf("render-page: block mounter") },
    });
  });
});

describe("the telemetry of the mounter", () => {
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

  const BLOCK = { [ATTR_NODE_ID]: "page/b", [ATTR_BLOCK_ID]: "b", [ATTR_BLOCK_VIEW]: "gauge.level", "url.path": "/shared/gauge.js", [ATTR_MODULE_VERSION]: "1.0.0" };

  it("gives one span and one duration for a mount and for each update, in the trace of the page", async () => {
    const { mounter, mount } = page();
    await trace.getTracer("test").startActiveSpan("page", async (root) => {
      const block = mount(plan("b"));
      await block.ready;
      mounter.setTheme(DARK);
      block.update(plan("b", { max: 2 }));
      block.unmount();
      root.end();
    });
    const spans = await capture.spans();
    const ids = new Map(spans.map((s) => [s.spanContext().spanId, s.name]));
    const named = (name: string) => spans.filter((s) => s.name === name);
    expect(spans.map((s) => [s.name, ids.get(s.parentSpanContext?.spanId ?? "")])).toEqual([
      [LOAD_SPAN, MOUNT_SPAN],
      [MOUNT_SPAN, "page"],
      [UPDATE_SPAN, "page"],
      [UPDATE_SPAN, "page"],
      ["page", undefined],
    ]);
    expect(only(named(MOUNT_SPAN)).attributes).toEqual(BLOCK);
    expect(named(UPDATE_SPAN).map((s) => s.attributes)).toEqual([{ ...BLOCK, [ATTR_UPDATE_REASON]: "theme" }, { ...BLOCK, [ATTR_UPDATE_REASON]: "plan" }]);
    expect(spans.every((s) => s.status.code === SpanStatusCode.UNSET)).toBe(true);
    const points = (await capture.metricPoints()).filter((p) => p.name.startsWith("page.block."));
    expect(points.map((p) => [p.name, p.attributes])).toEqual([
      [BLOCK_METRICS.mountDuration, { [ATTR_BLOCK_VIEW]: "gauge.level" }],
      [BLOCK_METRICS.updateDuration, { [ATTR_BLOCK_VIEW]: "gauge.level", [ATTR_UPDATE_REASON]: "theme" }],
      [BLOCK_METRICS.updateDuration, { [ATTR_BLOCK_VIEW]: "gauge.level", [ATTR_UPDATE_REASON]: "plan" }],
    ]);
    expect(await capture.logRecords()).toEqual([]);
  });

  it.each([
    ["with an async context", false],
    ["with no async context", true],
  ])("gives a failed span and one error record for a mount and an update that throw, %s", async (_, disabled) => {
    if (disabled) context.disable();
    let bad = true;
    const throws = (): never => {
      throw new TypeError("a defect");
    };
    const { mounter, mount, problems } = page({ component: () => (bad ? throws() : { update: throws, unmount: () => undefined }) });
    await mount(plan("b")).ready;
    bad = false;
    await mount(plan("b")).ready;
    mounter.setTheme(DARK);
    const failed = (await capture.spans()).filter((s) => s.status.code === SpanStatusCode.ERROR);
    const logs = await capture.logRecords();
    expect(failed.map((s) => [s.name, s.attributes["error.type"]])).toEqual([[MOUNT_SPAN, "mount"], [UPDATE_SPAN, "update"]]);
    expect(problems.map((p) => p.kind)).toEqual(["mount", "update"]);
    expect(logs).toHaveLength(2);
    problems.forEach(({ kind, record }, i) => {
      // The span, the log record and the error record of the problem name one trace.
      const { traceId, spanId } = failed[i]?.spanContext() ?? {};
      expect(record).toMatchObject({ traceId, spanId });
      expect(logs[i]?.spanContext).toMatchObject({ traceId, spanId });
      expect(logs[i]?.attributes).toMatchObject({ "error.record.id": record.id, "error.type": kind, ...BLOCK, [ATTR_MODULE_EXPORT]: "mount" });
    });
    const counts = (await capture.metricPoints()).filter((p) => p.name === BLOCK_METRICS.problems);
    expect(counts.map((p) => p.attributes["error.type"])).toEqual(["mount", "update"]);
  });

  it("runs each part of a block in the context of its node, also when another block starts it", async () => {
    const seen: [string, string | undefined][] = [];
    const see = (part: string): void => void seen.push([part, nodeIdOf()]);
    const { mounter, mount } = page({
      component: (_root, input) => {
        see("mount");
        return {
          update: () => {
            see("update");
            input.emit("e");
            input.announce("words");
          },
          unmount: () => see("unmount"),
        };
      },
      onEvent: () => see("event"),
      live: { announce: () => see("announce") },
    });
    const block = mount(plan("b"));
    await block.ready;
    context.with(nodeContext("page/other"), () => {
      mounter.setTheme(DARK);
      block.unmount();
      see("caller");
    });
    expect(seen).toEqual([["mount", "page/b"], ["update", "page/b"], ["event", "page/b"], ["announce", "page/b"], ["unmount", "page/b"], ["caller", "page/other"]]);
  });

  it("gives one error record for a module that does not load: the record of the loader", async () => {
    const { mount, problems } = page({ load: () => Promise.reject(new Error("no network")) });
    await mount(plan("b")).ready;
    const log = only(await capture.logRecords());
    expect(log.attributes["error.record.id"]).toBe(only(problems).record.id);
    const span = only((await capture.spans()).filter((s) => s.name === MOUNT_SPAN));
    expect([span.status.code, span.attributes["error.type"]]).toEqual([SpanStatusCode.ERROR, "import"]);
    expect((await capture.metricPoints()).filter((p) => p.name === BLOCK_METRICS.problems)).toEqual([]);
  });

  it("marks a mount that the host cancelled, with no failure and no duration", async () => {
    const { mount } = page();
    const block = mount(plan("b"));
    block.unmount();
    await block.ready;
    const span = only((await capture.spans()).filter((s) => s.name === MOUNT_SPAN));
    expect([span.status.code, span.attributes[ATTR_MOUNT_CANCELLED]]).toEqual([SpanStatusCode.UNSET, true]);
    expect((await capture.metricPoints()).filter((p) => p.name === BLOCK_METRICS.mountDuration)).toEqual([]);
  });

  it("does not mark the span of the caller as failed for an unmount that throws and for a plan of another module", async () => {
    const { mount, problems } = page({
      component: () => ({
        update: () => undefined,
        unmount: () => {
          throw new Error("a defect");
        },
      }),
    });
    const block = mount(plan("b"));
    await block.ready;
    trace.getTracer("test").startActiveSpan("caller", (caller) => {
      block.update(plan("b", {}, moduleRef("gauge", "2.0.0", "mount")));
      block.unmount();
      caller.end();
    });
    const caller = only((await capture.spans()).filter((s) => s.name === "caller"));
    expect(caller.status.code).toBe(SpanStatusCode.UNSET);
    expect(problems.map((p) => [p.kind, p.record.spanId])).toEqual([["module", caller.spanContext().spanId], ["unmount", caller.spanContext().spanId]]);
  });
});
