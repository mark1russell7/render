import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import * as fc from "fast-check";
import { seedOf } from "@mark1russell7/rigor-generators";
import { FakeDocument, type FakeNode } from "../../test/dom.ts";
import type { LayoutNode, LayoutPath } from "../format.ts";
import { ATTR_TAB_CAUSE, LAYOUT_ATTRIBUTE, LAYOUT_METRICS, pageLayout, type LayoutOptions, SLOT_ATTRIBUTE, tabKeyTarget } from "./layout.ts";

describe("the keys of a tab list", () => {
  it.each([
    ["ArrowRight", 0, 3, 1],
    ["ArrowRight", 2, 3, 0],
    ["ArrowLeft", 0, 3, 2],
    ["ArrowLeft", 2, 3, 1],
    ["Home", 2, 3, 0],
    ["End", 0, 3, 2],
    ["Enter", 1, 3, undefined],
    ["ArrowDown", 1, 3, undefined],
    ["ArrowRight", 0, 0, undefined],
  ])("%s from the tab %i of %i goes to %s", (key, index, count, target) => {
    expect(tabKeyTarget(key, index, count)).toBe(target);
  });

  it.each([
    ["ArrowRight", 0, 3, 2],
    ["ArrowLeft", 0, 3, 1],
    ["ArrowLeft", 2, 3, 0],
    ["Home", 2, 3, 0],
    ["End", 0, 3, 2],
    ["Enter", 1, 3, undefined],
  ])("%s from the tab %i of %i goes to %s in a list that reads from right to left", (key, index, count, target) => {
    expect(tabKeyTarget(key, index, count, true)).toBe(target);
  });

  it("stays in the list, and the right arrow then the left arrow comes back", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }).chain((count) => fc.tuple(fc.constant(count), fc.integer({ min: 0, max: count - 1 }))), fc.constantFrom("ArrowRight", "ArrowLeft", "Home", "End"), ([count, index], key) => {
        const next = tabKeyTarget(key, index, count);
        expect(next).toBeGreaterThanOrEqual(0);
        expect(next).toBeLessThan(count);
        expect(tabKeyTarget("ArrowLeft", tabKeyTarget("ArrowRight", index, count) ?? -1, count)).toBe(index);
      }),
      { seed: seedOf("render-page: tab keys") },
    );
  });
});

/** This function gives the nodes under a node, in the order of the document, that have an attribute with a value. */
const all = (node: FakeNode, name: string, value?: string): FakeNode[] => [
  ...(node.attributes.has(name) && (value === undefined || node.attributes.get(name) === value) ? [node] : []),
  ...node.children.flatMap((child) => all(child, name, value)),
];

/** The layout of the browser fixture: a row of two blocks, then three tabs. */
const LAYOUT: LayoutNode = {
  column: [
    { row: [{ block: "api" }, { block: "web" }] },
    {
      tabs: [
        { label: "Counts", node: { row: [{ block: "requests" }, { block: "errors" }] } },
        { label: "Stores", node: { column: [{ block: "db" }] } },
        { label: "Tables", node: { block: "services" } },
      ],
    },
  ],
};

/** A layout in the body of a false document, with the changes of tab that the host got. */
const drawn = (layout: LayoutNode = LAYOUT, options: LayoutOptions = {}) => {
  const document = new FakeDocument();
  const changes: [LayoutPath, number][] = [];
  const page = pageLayout(document.body as unknown as Element, layout, {
    document: document as unknown as Document,
    onTab: (path, index) => changes.push([path, index]),
    ...options,
  });
  const root = page.element as unknown as FakeNode;
  const tabs = all(root, "role", "tab");
  const panels = all(root, "role", "tabpanel");
  const [bar] = all(root, "role", "tablist");
  const state = () => ({ selected: tabs.map((t) => t.getAttribute("aria-selected")), stops: tabs.map((t) => t.tabIndex), hidden: panels.map((p) => p.hidden) });
  return { document, page, root, tabs, panels, bar, changes, state };
};

describe("the layout of a page", () => {
  it("has one slot for each block, in the order of the layout", () => {
    const { document, page, root } = drawn();
    expect(document.body.children).toEqual([root]);
    expect(root.getAttribute(LAYOUT_ATTRIBUTE)).toBe("page");
    expect(all(root, SLOT_ATTRIBUTE).map((s) => s.getAttribute(SLOT_ATTRIBUTE))).toEqual(["api", "web", "requests", "errors", "db", "services"]);
    expect(page.slot("db")).toBe(all(root, SLOT_ATTRIBUTE, "db")[0]);
    expect(page.slot("nothing")).toBeUndefined();
    expect(all(root, "data-page-row")).toHaveLength(2);
    expect(all(root, "data-page-column")).toHaveLength(2);
  });

  it("gives the tabs the roles of a tab list, one tab stop, and a panel with the name of its tab", () => {
    const { tabs, panels, bar, state } = drawn();
    expect(bar?.children).toEqual(tabs);
    expect(tabs.map((t) => [t.tag, t.type, t.textContent, t.id, t.getAttribute("aria-controls")])).toEqual([
      ["button", "button", "Counts", "page-1-tab-0", "page-1-panel-0"],
      ["button", "button", "Stores", "page-1-tab-1", "page-1-panel-1"],
      ["button", "button", "Tables", "page-1-tab-2", "page-1-panel-2"],
    ]);
    expect(panels.map((p) => [p.id, p.getAttribute("aria-labelledby"), p.tabIndex])).toEqual([
      ["page-1-panel-0", "page-1-tab-0", 0],
      ["page-1-panel-1", "page-1-tab-1", 0],
      ["page-1-panel-2", "page-1-tab-2", 0],
    ]);
    expect(state()).toEqual({ selected: ["true", "false", "false"], stops: [0, -1, -1], hidden: [false, true, true] });
  });

  it("gives the ids of a tabs node at the root, and of a second layout with its own prefix", () => {
    const { tabs } = drawn({ tabs: [{ label: "One", node: { block: "a" } }] }, { id: "side" });
    expect(tabs.map((t) => t.id)).toEqual(["side-root-tab-0"]);
  });

  it("selects a tab on a click, and tells the host only a change", () => {
    const { bar, tabs, changes, state } = drawn();
    bar?.dispatch("click", { path: [tabs[2] as FakeNode, bar] });
    bar?.dispatch("click", { path: [tabs[2] as FakeNode, bar] });
    bar?.dispatch("click", { path: [bar] });
    expect(state()).toEqual({ selected: ["false", "false", "true"], stops: [-1, -1, 0], hidden: [true, true, false] });
    expect(changes).toEqual([[[1], 2]]);
  });

  it("moves with the keys of a tab list, puts the focus on the new tab, and keeps the default of other keys", () => {
    const { document, bar, tabs, changes, state } = drawn();
    const key = (k: string, target: FakeNode | undefined = tabs[0]) => bar?.dispatch("keydown", { key: k, ...(target === undefined ? {} : { target }) })?.prevented ?? false;
    expect(key("ArrowLeft")).toBe(true);
    expect(state().selected).toEqual(["false", "false", "true"]);
    expect(document.activeElement).toBe(tabs[2]);
    expect(key("Home", tabs[2])).toBe(true);
    expect(document.activeElement).toBe(tabs[0]);
    expect(key("Home")).toBe(true);
    expect(key("Enter")).toBe(false);
    expect(key("ArrowRight", bar)).toBe(false);
    expect(changes).toEqual([
      [[1], 2],
      [[1], 0],
    ]);
  });

  it.each(["altKey", "ctrlKey", "metaKey"] as const)("leaves a key with %s to the browser", (modifier) => {
    const { document, bar, tabs, changes, state } = drawn();
    for (const k of ["ArrowLeft", "ArrowRight", "Home", "End"]) {
      expect(bar?.dispatch("keydown", { key: k, target: tabs[0] as FakeNode, [modifier]: true }).prevented ?? false).toBe(false);
    }
    expect(state().selected).toEqual(["true", "false", "false"]);
    expect(document.activeElement).toBeNull();
    expect(changes).toEqual([]);
  });

  it("moves the other way with the arrow keys when the tab list reads from right to left", () => {
    const { document, bar, tabs, state } = drawn();
    document.body.setAttribute("dir", "rtl");
    bar?.dispatch("keydown", { key: "ArrowLeft", target: tabs[0] as FakeNode });
    expect(state().selected).toEqual(["false", "true", "false"]);
    bar?.dispatch("keydown", { key: "ArrowRight", target: tabs[1] as FakeNode });
    expect(state().selected).toEqual(["true", "false", "false"]);
  });

  it("gives a tab list the name of the host: its words, or the element with its words", () => {
    const two: LayoutNode = { column: [{ tabs: [{ label: "One", node: { block: "a" } }] }, { tabs: [{ label: "Two", node: { block: "b" } }] }, { tabs: [{ label: "Three", node: { block: "c" } }] }] };
    const { root } = drawn(two, { tabListName: (path) => (path[0] === 0 ? { label: "Views" } : path[0] === 1 ? { labelledBy: "title" } : undefined) });
    expect(all(root, "role", "tablist").map((bar) => [bar.getAttribute("aria-label"), bar.getAttribute("aria-labelledby")])).toEqual([
      ["Views", null],
      [null, "title"],
      [null, null],
    ]);
  });

  it("selects a tab for the host, and refuses a path or an index that the layout does not have", () => {
    const { page, changes, state } = drawn();
    expect(page.select([1], 1)).toBe(true);
    expect(state().hidden).toEqual([true, false, true]);
    for (const [path, index] of [[[0], 0], [[1], 3], [[1], -1], [[1], 0.5]] as const) expect(page.select(path, index)).toBe(false);
    expect(changes).toEqual([]);
  });

  it("removes its element and its slots", () => {
    const { document, page } = drawn();
    page.remove();
    expect(document.body.children).toEqual([]);
    expect(page.slot("api")).toBeUndefined();
    expect(page.select([1], 1)).toBe(false);
  });

  it("adds one style sheet to the document for each layout, and to a shadow root", () => {
    const document = new FakeDocument();
    const dom = document as unknown as Document;
    pageLayout(document.body as unknown as Element, LAYOUT, { document: dom });
    pageLayout(document.body as unknown as Element, LAYOUT, { document: dom, id: "two" });
    expect(document.sheets).toHaveLength(1);
    expect(document.adoptedStyleSheets).toEqual(document.sheets);
    expect(document.sheets[0]?.text).toContain("[data-page-row]");
    const host = document.createElement("div");
    document.body.append(host);
    const shadow = host.attachShadow();
    const inner = document.createElement("div");
    shadow.append(inner);
    pageLayout(inner as unknown as Element, LAYOUT, { document: dom, id: "three" });
    expect(shadow.adoptedStyleSheets).toEqual(document.sheets);
    expect(document.observers.size).toBe(0);
  });

  it("adds the style of a layout in a detached element when the element comes into the document or a shadow root", () => {
    const document = new FakeDocument();
    const dom = document as unknown as Document;
    const loose = document.createElement("div");
    const other = document.createElement("div");
    pageLayout(loose as unknown as Element, LAYOUT, { document: dom });
    pageLayout(other as unknown as Element, LAYOUT, { document: dom, id: "two" });
    // A change of a box of a detached element adds no style.
    document.resize();
    expect(document.sheets).toEqual([]);
    expect(document.observers.size).toBe(2);
    document.body.append(loose);
    document.resize();
    expect(document.adoptedStyleSheets).toEqual(document.sheets);
    expect(document.sheets).toHaveLength(1);
    expect(document.observers.size).toBe(1);
    const host = document.createElement("div");
    document.body.append(host);
    const shadow = host.attachShadow();
    shadow.append(other);
    document.resize();
    expect(shadow.adoptedStyleSheets).toEqual(document.sheets);
    expect(document.observers.size).toBe(0);
  });

  it("stops the wait for a detached element at the removal of the layout", () => {
    const document = new FakeDocument();
    const loose = document.createElement("div");
    const page = pageLayout(loose as unknown as Element, LAYOUT, { document: document as unknown as Document });
    page.remove();
    expect(document.observers.size).toBe(0);
  });

  it("gives each block one slot, in the order of the layout, and each tab list one tab stop", async () => {
    const node: fc.Memo<LayoutNode> = fc.memo((depth) =>
      depth <= 1
        ? fc.record({ block: fc.constant("") })
        : fc.oneof(
            fc.record({ block: fc.constant("") }),
            fc.record({ row: fc.array(node(depth - 1), { minLength: 1, maxLength: 3 }) }),
            fc.record({ column: fc.array(node(depth - 1), { minLength: 1, maxLength: 3 }) }),
            fc.record({ tabs: fc.array(fc.record({ label: fc.constant("tab"), node: node(depth - 1) }), { minLength: 1, maxLength: 3 }) }),
          ),
    );
    // The blocks get keys in the order of the layout, so the order of the slots is the order of the keys.
    const keyed = (layout: LayoutNode, next = { n: 0 }): LayoutNode => {
      if ("block" in layout) return { block: `b${String((next.n += 1))}` };
      if ("row" in layout) return { row: layout.row.map((c) => keyed(c, next)) };
      if ("column" in layout) return { column: layout.column.map((c) => keyed(c, next)) };
      return { tabs: layout.tabs.map((t) => ({ label: t.label, node: keyed(t.node, next) })) };
    };
    await fc.assert(
      fc.property(node(4), (raw) => {
        const layout = keyed(raw);
        const { root } = drawn(layout);
        const keys = all(root, SLOT_ATTRIBUTE).map((s) => s.getAttribute(SLOT_ATTRIBUTE));
        expect(keys).toEqual(keys.map((_, i) => `b${String(i + 1)}`));
        for (const list of all(root, "role", "tablist")) expect(list.children.filter((t) => t.tabIndex === 0)).toHaveLength(1);
        const ids = all(root, "role", "tab").map((t) => t.id);
        expect(new Set(ids).size).toBe(ids.length);
      }),
      { seed: seedOf("render-page: layout slots") },
    );
  });
});

describe("the telemetry of the tabs", () => {
  let capture: OwnSdkTelemetryCapture;
  let unregister: () => void;

  beforeEach(() => {
    capture = captureTelemetry();
    unregister = capture.register();
  });

  afterEach(async () => {
    unregister();
    await capture.shutdown();
  });

  it("counts each change of a tab by its cause, and no key or click that changes nothing", async () => {
    const { page, bar, tabs } = drawn();
    bar?.dispatch("click", { path: [tabs[1] as FakeNode, bar] });
    bar?.dispatch("click", { path: [tabs[1] as FakeNode, bar] });
    bar?.dispatch("keydown", { key: "ArrowRight", target: tabs[1] as FakeNode });
    bar?.dispatch("keydown", { key: "End", target: tabs[2] as FakeNode });
    bar?.dispatch("keydown", { key: "ArrowLeft", target: tabs[2] as FakeNode, altKey: true });
    page.select([1], 0);
    page.select([1], 0);
    page.select([1], 9);
    const metrics = (await capture.metricReader.collect()).resourceMetrics.scopeMetrics.flatMap((scope) => scope.metrics);
    const changed = metrics.find((metric) => metric.descriptor.name === LAYOUT_METRICS.tabChanges);
    expect(changed?.descriptor.unit).toBe("{change}");
    expect(Object.fromEntries((changed?.dataPoints ?? []).map((point) => [String(point.attributes[ATTR_TAB_CAUSE]), point.value]))).toEqual({ click: 1, key: 1, host: 1 });
  });
});
