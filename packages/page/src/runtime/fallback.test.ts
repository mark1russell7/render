import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { context, SpanStatusCode } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { seedOf } from "@mark1russell7/rigor-generators";
import { asyncStep, runModelAsync } from "@mark1russell7/rigor-testkit/model";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import { countNodes, FakeDocument, type FakeNode } from "../../test/dom.ts";
import { moduleRef } from "../../test/modules.ts";
import { DARK, LIGHT } from "../../test/themes.ts";
import type { DrawPlan } from "../plan.ts";
import { ATTR_BLOCK_FALLBACK, ATTR_BLOCK_VIEW, BLOCK_METRICS, MOUNT_SPAN } from "./block-telemetry.ts";
import type { Mount, MountInput, Theme } from "./contract.ts";
import { FALLBACK_ATTRIBUTE, MISSING_PART, type TableView } from "./fallback.ts";
import { moduleLoader } from "./loader.ts";
import { blockMounter, type BlockProblem } from "./mount.ts";
import { LOAD_SPAN } from "./telemetry.ts";

const TABLE: TableView = { view: "table.rows", ...moduleRef("table", "1.0.0", "mount") };

/** The props of the fixture component: it throws in its mount or in its update when they tell so. */
interface Props {
  readonly n?: number;
  readonly bad?: boolean;
}

const plan = (block: string, props: Props = {}, data?: unknown, module = "gauge"): DrawPlan => ({ kind: "draw", block, slot: [0], view: `${module}.view`, major: 1, props, ...moduleRef(module, "1.0.0", "mount"), ...(data === undefined ? {} : { data }) });

/** A page with a false DOM. Its host has the modules `gauge` and `table`, and it has no module `absent`. */
const page = (options: { readonly table?: TableView | undefined; readonly tableMount?: Mount; readonly onEvent?: () => void } = { table: TABLE }) => {
  const document = new FakeDocument();
  const problems: BlockProblem[] = [];
  const events: unknown[] = [];
  const inputs: MountInput[] = [];
  const tables = { mounts: 0, updates: 0, unmounts: 0 };
  /** A component that shows its facts as text: the name, the JSON of `facts` and the scheme of the theme. */
  const shows = (name: string, facts: (input: { readonly props: unknown; readonly data?: unknown }) => unknown): Mount => (root, input) => {
    const p = document.createElement("p");
    root.append(p as unknown as Node);
    const draw = ({ props, data, theme }: { readonly props: unknown; readonly data?: unknown; readonly theme: Theme }): void => {
      if ((props as Props).bad === true) throw new TypeError(`${name} has a defect`);
      p.textContent = `${name} ${JSON.stringify(facts({ props, data }))} ${theme.scheme}`;
    };
    draw(input);
    return { update: draw, unmount: () => undefined };
  };
  const gauge: Mount = (root, input) => {
    inputs.push(input);
    return shows("gauge", ({ props }) => (props as Props).n)(root, input);
  };
  const table: Mount = (root, input) => {
    tables.mounts += 1;
    const made = shows("table", ({ data }) => data)(root, input);
    return {
      update: (next) => {
        tables.updates += 1;
        made.update(next);
      },
      unmount: () => void (tables.unmounts += 1),
    };
  };
  const modules: Readonly<Record<string, Mount>> = { gauge, table: options.tableMount ?? table };
  const mounter = blockMounter({
    loader: moduleLoader({
      load: (url) => {
        const mount = modules[/shared\/(\w+)\.js/u.exec(url)?.[1] ?? ""];
        return mount === undefined ? Promise.reject(new TypeError("status 404")) : Promise.resolve({ mount });
      },
    }),
    theme: LIGHT,
    onEvent: options.onEvent ?? ((...event) => void events.push(event)),
    onProblem: (problem) => void problems.push(problem),
    document: document as unknown as Document,
    ...(options.table === undefined ? {} : { table: options.table }),
  });
  const mount = (p: DrawPlan) => mounter.mount(document.body as unknown as Element, p);
  return { document, mounter, mount, problems, events, inputs, tables };
};

/** This function gives the text of each node that a reader sees, in the order of the page. */
const texts = (node: FakeNode): string[] => [...(node.textContent === "" ? [] : [node.textContent]), ...[...(node.shadowRoot === undefined ? [] : [node.shadowRoot]), ...node.children].flatMap(texts)];

const shownTexts = (element: HTMLElement): string[] => texts(element as unknown as FakeNode);

const ABSENT = "The part absent.view is missing: the module /shared/absent.js, version 1.0.0, did not load (status 404).";
const MOUNT = "The part gauge.view is missing: the mount of the block b failed (gauge has a defect).";
const UPDATE = "The part gauge.view is missing: the update of the block b failed (gauge has a defect).";
const ROWS = { rows: [{ id: "a" }] };
const TABLE_TEXT = 'table {"rows":[{"id":"a"}]} light';

describe("the fallback of a block", () => {
  it.each([
    ["does not load", plan("b", {}, ROWS, "absent"), "import", ABSENT],
    ["throws in its mount", plan("b", { bad: true }, ROWS), "mount", MOUNT],
  ])("shows the reason and the table of the data for a module that %s, and the other blocks draw", async (_, bad, kind, words) => {
    const { document, mount, problems } = page();
    const blocks = [mount(plan("a", { n: 1 })), mount(bad), mount(plan("c", { n: 3 }))];
    // When the promise of the mount ends, the table is there.
    expect(await Promise.all(blocks.map((b) => b.ready))).toEqual([true, false, true]);
    expect(texts(document.body)).toEqual(["gauge 1 light", words, TABLE_TEXT, "gauge 3 light"]);
    expect(problems.map((p) => [p.kind, p.block])).toEqual([[kind, "b"]]);
    const [note, table] = document.body.children[1]?.shadowRoot?.children ?? [];
    expect(note?.attributes.get("part")).toBe(MISSING_PART);
    expect(table?.attributes.get(FALLBACK_ATTRIBUTE)).toBe("b");
  });

  it("shows the reason and the table for an update that throws, and no node of the component stays", async () => {
    const { mount, problems } = page();
    const block = mount(plan("b", { n: 1 }, ROWS));
    await block.ready;
    block.update(plan("b", { bad: true }, ROWS));
    await expect.poll(() => shownTexts(block.element)).toEqual([UPDATE, TABLE_TEXT]);
    expect(problems.map((p) => p.kind)).toEqual(["update"]);
  });

  it("removes the fallback when the next plan draws", async () => {
    const { mount, problems, tables } = page();
    const block = mount(plan("b", { bad: true }, ROWS));
    await block.ready;
    block.update(plan("b", { n: 2 }, ROWS));
    expect(shownTexts(block.element)).toEqual(["gauge 2 light"]);
    expect(tables).toEqual({ mounts: 1, updates: 0, unmounts: 1 });
    // The style of the fallback goes with it: the theme sheet stays.
    expect((block.element as unknown as FakeNode).shadowRoot?.adoptedStyleSheets).toHaveLength(1);
    expect(problems).toHaveLength(1);
  });

  it("keeps the table view when the next plan fails too, and gives it the new data", async () => {
    const { mount, problems, tables } = page();
    const bad = plan("b", { bad: true }, ROWS);
    const block = mount(bad);
    await block.ready;
    block.update(bad);
    expect(problems).toHaveLength(1);
    block.update(plan("b", { bad: true }, ROWS));
    expect(tables).toEqual({ mounts: 1, updates: 0, unmounts: 0 });
    block.update(plan("b", { bad: true }, { rows: [] }));
    expect(shownTexts(block.element)).toEqual([MOUNT, 'table {"rows":[]} light']);
    expect(tables).toEqual({ mounts: 1, updates: 1, unmounts: 0 });
    expect(problems).toHaveLength(3);
  });

  it("follows the data and the theme when the module did not load, with one problem", async () => {
    const { mounter, mount, problems } = page();
    const block = mount(plan("b", {}, undefined, "absent"));
    await block.ready;
    expect(shownTexts(block.element)).toEqual([ABSENT]);
    block.update(plan("b", {}, ROWS, "absent"));
    await expect.poll(() => shownTexts(block.element)).toEqual([ABSENT, TABLE_TEXT]);
    mounter.setTheme(DARK);
    expect(shownTexts(block.element)).toEqual([ABSENT, 'table {"rows":[{"id":"a"}]} dark']);
    block.update(plan("b", {}, undefined, "absent"));
    expect(shownTexts(block.element)).toEqual([ABSENT]);
    expect(problems).toHaveLength(1);
  });

  it("shows only the reason when the host gives no table view", async () => {
    const { mount, problems } = page({});
    const block = mount(plan("b", {}, ROWS, "absent"));
    expect(await block.ready).toBe(false);
    expect(shownTexts(block.element)).toEqual([ABSENT]);
    expect(problems).toHaveLength(1);
  });

  it("names both parts when the table view does not load, with one problem for each", async () => {
    const { mount, problems } = page({ table: { view: "lost.view", ...moduleRef("lost", "1.0.0", "mount") } });
    const block = mount(plan("b", { bad: true }, ROWS));
    expect(await block.ready).toBe(false);
    expect(shownTexts(block.element)).toEqual([MOUNT, "The part lost.view is missing: the module /shared/lost.js, version 1.0.0, did not load (status 404)."]);
    expect(problems.map((p) => [p.kind, p.module.href])).toEqual([["mount", "/shared/gauge.js"], ["import", "/shared/lost.js"]]);
  });

  it("mounts a table view that threw again with the next data", async () => {
    const { mount, problems } = page({
      table: TABLE,
      tableMount: (root, { data }) => {
        if (data === ROWS) throw new Error("bad rows");
        root.append(Object.assign(new FakeDocument().createElement("p"), { textContent: "a table" }) as unknown as Node);
        return { update: () => undefined, unmount: () => undefined };
      },
    });
    const block = mount(plan("b", {}, ROWS, "absent"));
    await block.ready;
    expect(shownTexts(block.element)).toEqual([ABSENT, "The part table.rows is missing: the mount of the table view of the block b failed (bad rows)."]);
    block.update(plan("b", {}, { rows: [] }, "absent"));
    expect(shownTexts(block.element)).toEqual([ABSENT, "a table"]);
    expect(problems.map((p) => p.kind)).toEqual(["import", "mount"]);
  });

  it("does not use the table view for itself", async () => {
    const { mount, problems } = page({
      table: TABLE,
      tableMount: () => {
        throw new Error("bad rows");
      },
    });
    const block = mount({ ...plan("b", {}, ROWS, "table"), view: "table.rows" });
    await block.ready;
    expect(shownTexts(block.element)).toEqual(["The part table.rows is missing: the mount of the block b failed (bad rows)."]);
    expect(problems).toHaveLength(1);
  });

  it("gives no event and no style of a component that failed", async () => {
    const { mount, events, inputs } = page();
    const block = mount(plan("b", { bad: true }));
    await block.ready;
    const root = (block.element as unknown as FakeNode).shadowRoot;
    const sheets = root?.adoptedStyleSheets;
    inputs[0]?.emit("late");
    inputs[0]?.addStyle("p { display: none; }");
    expect(events).toEqual([]);
    expect(root?.adoptedStyleSheets).toBe(sheets);
  });

  it("shows a cause with no secret", async () => {
    const { mount } = page({
      tableMount: () => {
        throw new Error("no answer from /rows?token=abcdef0123456789");
      },
    });
    const block = mount(plan("b", {}, undefined, "table"));
    await block.ready;
    expect(shownTexts(block.element).join()).toContain("no answer from /rows?token=");
    expect(shownTexts(block.element).join()).not.toContain("abcdef0123456789");
  });

  it("stops the table view at the unmount, also when its load did not end", async () => {
    const { document, mount, tables, problems } = page();
    const before = countNodes(document.body);
    const block = mount(plan("b", { bad: true }, ROWS));
    await block.ready;
    block.unmount();
    expect(tables).toEqual({ mounts: 1, updates: 0, unmounts: 1 });
    const second = mount(plan("c", { n: 1 }, ROWS));
    await second.ready;
    second.update(plan("c", { bad: true }, ROWS));
    second.unmount();
    await second.ready;
    await new Promise((done) => setTimeout(done, 0));
    expect(tables.mounts).toBe(1);
    expect(countNodes(document.body)).toBe(before);
    expect(problems.map((p) => p.kind)).toEqual(["mount", "update"]);
  });

  it("stops a component one time when the host unmounts the block in an update that throws", async () => {
    let unmounts = 0;
    const made = page({
      tableMount: () => ({
        update: () => {
          block.unmount();
          throw new Error("a late defect");
        },
        unmount: () => void (unmounts += 1),
      }),
    });
    const block = made.mount(plan("b", {}, ROWS, "table"));
    await block.ready;
    block.update(plan("b", {}, undefined, "table"));
    expect(unmounts).toBe(1);
    expect(made.problems.map((p) => p.kind)).toEqual(["update"]);
    expect(made.document.body.children).toEqual([]);
  });
});

describe("a failure in an event of the component", () => {
  it("keeps the component of the newest plan when the update of an old component throws", async () => {
    const made = page({
      table: TABLE,
      tableMount: (_, { emit, props: first }) => {
        drawn.push((first as Props).n);
        return {
          update: ({ props }) => {
            if ((props as Props).bad !== true) emit("change");
            throw new Error("a defect");
          },
          unmount: () => undefined,
        };
      },
      onEvent: () => {
        block.update(plan("b", { bad: true }, undefined, "table"));
        block.update(plan("b", { n: 2 }, undefined, "table"));
      },
    });
    const drawn: unknown[] = [];
    const block = made.mount(plan("b", { n: 0 }, undefined, "table"));
    await block.ready;
    block.update(plan("b", { n: 1 }, undefined, "table"));
    expect(drawn).toEqual([0, 2]);
    expect(shownTexts(block.element)).toEqual([]);
    expect(made.problems.map((p) => p.kind)).toEqual(["update", "update"]);
  });
});

describe("each order of good and bad steps", () => {
  it("shows the component or its fallback in each block, gives one problem for each failure, and leaves no node", async () => {
    interface Shown {
      readonly absent: boolean;
      failed: boolean;
      n: number;
      rows: number | undefined;
      gone: boolean;
    }
    interface Model {
      theme: Theme;
      failures: number;
      readonly blocks: Shown[];
    }
    interface Sut extends ReturnType<typeof page> {
      readonly handles: ReturnType<ReturnType<typeof page>["mount"]>[];
    }
    const pick = fc.nat({ max: 4 });
    const facts = fc.record({ n: fc.nat({ max: 3 }), bad: fc.boolean(), rows: fc.option(fc.nat({ max: 3 }), { nil: undefined }) });
    const planOf = (i: number, absent: boolean, { n, bad, rows }: { readonly n: number; readonly bad: boolean; readonly rows: number | undefined }) => plan(`${i}`, { n, bad }, rows, absent ? "absent" : "gauge");
    await runModelAsync<Sut, Model>({
      create: () => ({ sut: { ...page(), handles: [] }, model: { theme: LIGHT, failures: 0, blocks: [] } }),
      steps: fc.oneof(
        fc.tuple(fc.boolean(), facts).map(([absent, f]) =>
          asyncStep<Sut, Model>(`mount ${JSON.stringify({ absent, ...f })}`, async (sut, model) => {
            const handle = sut.mount(planOf(model.blocks.length, absent, f));
            sut.handles.push(handle);
            const failed = absent || f.bad;
            expect(await handle.ready).toBe(!failed);
            model.blocks.push({ absent, failed, n: f.n, rows: f.rows, gone: false });
            if (failed) model.failures += 1;
          }),
        ),
        fc.tuple(pick, facts).map(([i, f]) =>
          asyncStep<Sut, Model>(`update ${i} ${JSON.stringify(f)}`, async (sut, model) => {
            const block = model.blocks[i];
            if (block === undefined) return;
            sut.handles[i]?.update(planOf(i, block.absent, f));
            // The table view loads in the background after an update that throws.
            await new Promise((done) => setTimeout(done, 0));
            if (block.gone) return;
            Object.assign(block, { failed: block.absent || f.bad, n: f.n, rows: f.rows });
            if (!block.absent && f.bad) model.failures += 1;
          }),
        ),
        fc.constantFrom(LIGHT, DARK).map((theme) =>
          asyncStep<Sut, Model>(`theme ${theme.scheme}`, (sut, model) => {
            sut.mounter.setTheme(theme);
            model.theme = theme;
          }),
        ),
        pick.map((i) =>
          asyncStep<Sut, Model>(`unmount ${i}`, (sut, model) => {
            sut.handles[i]?.unmount();
            const block = model.blocks[i];
            if (block !== undefined) block.gone = true;
          }),
        ),
      ),
      check: (sut, model) => {
        const expected = model.blocks.flatMap((b, i) => {
          if (b.gone) return [];
          if (!b.failed) return [[`gauge ${b.n} ${model.theme.scheme}`]];
          const note = expect.stringContaining(b.absent ? "The part absent.view is missing" : `of the block ${i} failed (gauge has a defect)`) as string;
          return [[note, ...(b.rows === undefined ? [] : [`table ${b.rows} ${model.theme.scheme}`])]];
        });
        expect(sut.document.body.children.map(texts)).toEqual(expected);
        expect(sut.problems).toHaveLength(model.failures);
        expect(new Set(sut.problems.map((p) => p.record.id)).size).toBe(model.failures - Math.max(0, model.blocks.filter((b) => b.absent).length - 1));
        // Each table view that does not show stopped.
        expect(sut.tables.mounts - sut.tables.unmounts).toBe(model.blocks.filter((b) => !b.gone && b.failed && b.rows !== undefined).length);
      },
      maxSteps: 30,
      numRuns: 100,
      parameters: { seed: seedOf("render-page: block fallback") },
    });
  });
});

describe("the telemetry of a fallback", () => {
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

  it.each([
    ["does not load", plan("b", {}, ROWS, "absent"), "import"],
    ["throws", plan("b", { bad: true }, ROWS), "mount"],
  ])("gives one record for a module that %s, and the mount of the table view is a child of the failed mount", async (_, bad, kind) => {
    const { mount, problems } = page();
    await mount(bad).ready;
    const spans = await capture.spans();
    const mounts = spans.filter((s) => s.name === MOUNT_SPAN);
    const failed = mounts.find((s) => s.status.code === SpanStatusCode.ERROR);
    const table = mounts.find((s) => s.attributes[ATTR_BLOCK_FALLBACK] === true);
    expect(mounts).toHaveLength(2);
    expect(table?.parentSpanContext?.spanId).toBe(failed?.spanContext().spanId);
    expect(table?.attributes).toMatchObject({ [ATTR_BLOCK_VIEW]: "table.rows" });
    expect(table?.status.code).toBe(SpanStatusCode.UNSET);
    // The trace link of the record names the span that failed: the import, or the mount.
    const source = kind === "import" ? spans.find((s) => s.name === LOAD_SPAN && s.status.code === SpanStatusCode.ERROR) : failed;
    const logs = await capture.logRecords();
    expect(problems).toHaveLength(1);
    expect(problems[0]?.record).toMatchObject({ traceId: source?.spanContext().traceId, spanId: source?.spanContext().spanId });
    expect(logs.map((l) => l.attributes["error.record.id"])).toEqual([problems[0]?.record.id]);
  });

  it("marks the metrics of the table view in a block that failed, and of no other block", async () => {
    const { mount } = page();
    await Promise.all([mount(plan("a", { n: 1 })).ready, mount(plan("b", { bad: true }, ROWS)).ready]);
    const points = (await capture.metricPoints()).filter((p) => p.name === BLOCK_METRICS.mountDuration);
    expect(points.map((p) => p.attributes)).toEqual([
      { [ATTR_BLOCK_VIEW]: "gauge.view" },
      { [ATTR_BLOCK_VIEW]: "gauge.view", "error.type": "mount" },
      { [ATTR_BLOCK_VIEW]: "table.rows", [ATTR_BLOCK_FALLBACK]: true },
    ]);
  });
});
