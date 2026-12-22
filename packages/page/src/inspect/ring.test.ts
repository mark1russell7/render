import { CONTEXT_INSPECTOR_TAG } from "@mark1russell7/otel-ts/inspector-view";
import type { ContextInspection } from "@mark1russell7/otel-ts/inspector";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeNode } from "../../test/dom.ts";
import { DRAWS } from "../../test/charts-page.ts";
import { inspectHost, type InspectHost } from "../../test/inspect-host.ts";
import { BARS_SPAN } from "../../test/charts.ts";
import { PANEL_ATTRIBUTE } from "./panel.ts";
import { nodeRing, TELEMETRY_ACTION, type NodeRing, type NodeRingOptions } from "./ring.ts";
import { INSPECT_METRICS, INSPECT_SCOPE } from "./telemetry.ts";

/** A class that is not undefined, so the element of the inspector has its name before the test. */
const HTML = Object;
const nodesOf = (node: FakeNode): FakeNode[] => [node, ...node.children.flatMap(nodesOf)];

describe("the action Telemetry of the ring of a block", () => {
  let host: InspectHost;
  let ring: NodeRing;
  beforeEach(async () => {
    // The element of the context inspector is in otel-ts, and its own tests draw it. Here it is a node with the property `read`.
    vi.stubGlobal("customElements", { get: () => HTML, define: () => undefined });
    host = await inspectHost();
  });
  afterEach(async () => {
    ring.stop();
    await host.stop();
    vi.unstubAllGlobals();
  });

  const start = (options: Partial<NodeRingOptions> = {}): void => {
    ring = nodeRing({ page: host.page, signals: host.signals, ...options });
  };
  const all = (): FakeNode[] => nodesOf(host.document.body);
  const circles = (): FakeNode[] => all().filter((n) => n.getAttribute("role") === "menuitem");
  const panels = (): FakeNode[] => all().filter((n) => n.attributes.has(PANEL_ATTRIBUTE));
  const slot = (block: string): FakeNode => host.page.layout.slot(block) as unknown as FakeNode;
  const open = (block: string): FakeNode => slot(block).dispatch("contextmenu", {}) as unknown as FakeNode;
  const run = (label: string): void => circles().find((n) => n.getAttribute("aria-label") === label)!.click();
  const inspector = (): FakeNode & { readonly read: () => ContextInspection } => all().find((n) => n.tag === CONTEXT_INSPECTOR_TAG) as never;
  const rows = (): string[][] => all().filter((n) => n.tag === "tr").map((row) => row.children.map((cell) => cell.textContent));

  it("shows the records of that block only", () => {
    start();
    open("jobs");
    expect(circles().map((n) => n.getAttribute("aria-label"))).toEqual(["Telemetry"]);
    expect(panels()).toEqual([]);
    run("Telemetry");
    expect(circles()).toEqual([]);
    expect(panels().map((n) => [n.getAttribute(PANEL_ATTRIBUTE), n.getAttribute("aria-label"), n.getAttribute("role")])).toEqual([["page/jobs", "Telemetry of Jobs of a day", "dialog"]]);
    expect(inspector().read().spans.map((s) => s.name)).toContain(BARS_SPAN);
    inspector().read();
    expect(rows()[0]).toEqual(["Name", "Attributes", "Count", "Sum", "Last"]);
    expect(rows()).toContainEqual([DRAWS, "", "1", "1", "1"]);

    open("tags");
    run("Telemetry");
    // The page has one panel, and it is of the other block.
    expect(panels().map((n) => n.getAttribute(PANEL_ATTRIBUTE))).toEqual(["page/tags"]);
    expect(panels()[0]?.children[0]?.textContent).toBe("Telemetry of tags");
    expect(inspector().read().spans.map((s) => s.name)).not.toContain(BARS_SPAN);
    expect(rows().flat()).not.toContain(DRAWS);
  });

  it("shows a new record at the next read, with the unit and the attributes of a metric and no sum of a gauge", () => {
    start({ refreshMs: 250 });
    expect(ring.inspect("jobs")).toBe(true);
    expect(inspector().getAttribute("refresh-ms")).toBe("250");
    host.chart().meter?.createGauge("depth", { unit: "m" }).record(1.23456, { x: 1, y: "b" });
    host.chart().tracer?.startSpan("late").end();
    expect(inspector().read().spans.map((s) => s.name)).toContain("late");
    expect(rows()).toContainEqual(["depth (m)", "x=1, y=b", "1", "", "1.2346"]);
  });

  it("tells that a block has no metric", () => {
    start({ signals: { of: () => ({ spans: [], logs: [], metrics: [] }) } });
    ring.inspect("tags");
    inspector().read();
    expect(all().map((n) => n.textContent)).toContain("No metric");
  });

  it.each([
    ["the key Escape", () => void panels()[0]!.dispatch("keydown", { key: "Escape" })],
    ["the close button of the inspector", () => void panels()[0]!.dispatch("otel-inspector-close", {})],
    ["the stop of the ring", () => ring.stop()],
  ])("closes the panel with %s, and gives the focus back", (_, close) => {
    start();
    const before = host.document.createElement("button");
    host.document.body.append(before);
    before.focus();
    open("jobs");
    expect(host.document.activeElement).toBe(circles()[0]);
    run("Telemetry");
    expect(host.document.activeElement).toBe(panels()[0]);
    panels()[0]!.dispatch("keydown", { key: "a" });
    expect(panels()).toHaveLength(1);
    close();
    expect([panels(), host.document.activeElement === before]).toEqual([[], true]);
  });

  it("gives the focus back to an element in a shadow root, also when the ring closes with no action", () => {
    start();
    const focus = vi.fn<() => void>();
    const field = Object.assign(host.document.createElement("input"), { focus });
    host.document.body.append(field);
    const inner = host.document.createElement("div");
    host.document.body.append(inner);
    Object.assign(inner.attachShadow(), { activeElement: field });
    inner.focus();
    open("jobs");
    circles()[0]!.parent!.dispatch("keydown", { key: "Escape" });
    expect([circles(), panels(), focus.mock.calls.length]).toEqual([[], [], 1]);
  });

  it("shows the actions of the host before Telemetry, and gives the host their runs", () => {
    const onRun = vi.fn<NonNullable<NodeRingOptions["onRun"]>>();
    const copy = { id: "copy", label: "Copy" };
    start({ actions: (block) => (block === "jobs" ? [copy] : []), onRun });
    open("jobs");
    expect(circles().map((n) => n.getAttribute("aria-label"))).toEqual(["Copy", TELEMETRY_ACTION.label]);
    run("Copy");
    expect(onRun.mock.calls).toEqual([[copy, "jobs", []]]);
    expect(panels()).toEqual([]);
    open("tags");
    expect(circles().map((n) => n.getAttribute("aria-label"))).toEqual(["Telemetry"]);
  });

  it("opens one ring at a time, and none after the stop", () => {
    start();
    open("jobs");
    open("tags");
    expect(circles()).toHaveLength(1);
    ring.stop();
    open("jobs");
    expect(circles()).toEqual([]);
  });

  it("gives false for a key with no block, and opens no panel", () => {
    start();
    expect([ring.inspect("none"), panels()]).toEqual([false, []]);
  });

  it("counts each panel that opens, outside the records of the node", async () => {
    start();
    ring.inspect("jobs");
    ring.inspect("tags");
    const points = (await host.capture.metricPoints()).filter((p) => p.name === INSPECT_METRICS.opens);
    expect(points.map((p) => p.attributes)).toEqual([{}]);
    for (const block of ["jobs", "tags"]) expect(host.signals.of(host.page.nodeId(block)).metrics.map((m) => m.name)).not.toContain(INSPECT_METRICS.opens);
  });

  it("gives one error record for a read that fails, and the inspector shows the words", async () => {
    const signals: NodeRingOptions["signals"] = {
      of: () => {
        throw new Error("a defect of the store");
      },
    };
    start({ signals });
    ring.inspect("jobs");
    for (let i = 0; i < 3; i += 1) expect(() => inspector().read()).toThrow("a defect of the store");
    const records = (await host.capture.logRecords()).filter((r) => r.instrumentationScope.name === INSPECT_SCOPE);
    expect(records.map((r) => r.attributes["exception.message"])).toEqual(["a defect of the store"]);
  });
});
