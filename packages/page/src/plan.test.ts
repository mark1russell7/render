import { ok, err } from "@mark1russell7/optional";
import type { BindError, Bound } from "@mark1russell7/splay/bind";
import { shapeById } from "@mark1russell7/splay/shapes";
import { describe, expect, it } from "vitest";
import { CATALOG, copyJson, sampleValue } from "../test/fixtures.ts";
import { nodeAt } from "./changes.ts";
import type { PageValue } from "./format.ts";
import { cutOf, initialState, layoutOrder, linkState, planBlock, planPage, readLinkState, shows } from "./plan.ts";

const bound = (shape: string, data: Record<string, unknown[]>, cuts: Bound["cuts"] = []): Bound => {
  const found = shapeById(shape);
  if (found === undefined) throw new Error(`no shape ${shape}`);
  return { shape: found, data: data as Bound["data"], cuts };
};

const FAILED: BindError = { stage: "source", path: [], expected: "rows", found: "a time-out" } as unknown as BindError;

describe("the draw plan", () => {
  it("gives one plan for each block in the order of the layout", () => {
    expect(layoutOrder(sampleValue().layout)).toEqual(["picker", "latency", "errors", "note"]);
    expect(planPage(sampleValue(), { catalog: CATALOG }).map((p) => `${p.block}:${p.kind}`)).toEqual(["picker:draw", "latency:hidden", "errors:draw", "note:hidden"]);
  });

  it("draws the inline rows of a block with its module, title and note", () => {
    const value = copyJson(sampleValue()) as unknown as { blocks: Record<string, Record<string, unknown>> };
    (value.blocks["picker"] as Record<string, unknown>)["note"] = "Pick one.";
    expect(planBlock(value as unknown as PageValue, "picker", { catalog: CATALOG })).toEqual({
      kind: "draw",
      block: "picker",
      view: "table.rows",
      major: 1,
      version: "1.0.0",
      slot: [0, 0],
      module: { href: "/shared/table.js", export: "mountTable" },
      props: {},
      data: { rows: [{ id: "api" }, { id: "web" }] },
      title: "Services",
      note: "Pick one.",
    });
  });

  it("gives the component the plain data of each literal document in props, rows and initial values", () => {
    const value = copyJson(sampleValue()) as unknown as { blocks: Record<string, unknown>; state: Record<string, unknown> };
    value.blocks["picker"] = { view: "table.rows", props: { axis: { type: "lit", value: { type: "time", value: 0 } } }, rows: { rows: [{ type: "lit", value: { type: "cpu", value: 3 } }] } };
    value.state["axis"] = { schema: true, initial: { type: "lit", value: { type: "lit", value: 1 } } };
    const page = value as unknown as PageValue;
    expect(planBlock(page, "picker", { catalog: CATALOG })).toMatchObject({ kind: "draw", props: { axis: { type: "time", value: 0 } }, data: { rows: [{ type: "cpu", value: 3 }] } });
    expect(initialState(page)["axis"]).toEqual({ type: "lit", value: 1 });
  });

  it("names the version of the module: the version of the record, or the major of a kept older module", () => {
    const value = copyJson(sampleValue()) as unknown as { blocks: Record<string, Record<string, unknown>> };
    value.blocks["latency"] = { view: "chart.time-series" };
    value.blocks["picker"] = { view: "chart.time-series", major: 1 };
    const plans = planPage(value as unknown as PageValue, { catalog: CATALOG });
    expect(plans[1]).toMatchObject({ kind: "draw", block: "latency", major: 2, version: "2.0.0", module: { href: "/shared/chart.js" } });
    expect(plans[0]).toMatchObject({ kind: "draw", block: "picker", major: 1, version: "1", module: { href: "/shared/chart-1.js" } });
  });

  it("names the version of the record for a block that a migration moves to it", () => {
    const value = copyJson(sampleValue()) as unknown as { blocks: Record<string, Record<string, unknown>> };
    value.blocks["picker"] = { view: "chart.time-series", major: 1, props: { label: "ms" } };
    const catalog = CATALOG.map((r) => {
      if (r.id !== "chart.time-series") return r;
      const { majors: _kept, ...record } = r;
      return { ...record, migrations: [{ from: 1, steps: [{ op: "move" as const, from: "/label", path: "/yLabel" }] }] };
    });
    expect(planBlock(value as unknown as PageValue, "picker", { catalog })).toMatchObject({ version: "2.0.0", module: { href: "/shared/chart.js" }, props: { yLabel: "ms" } });
  });

  it("gives each plan the slot of its block in the layout, also for a hidden block", () => {
    const value = sampleValue();
    const plans = planPage(value, { catalog: CATALOG });
    expect(plans.map((p) => p.slot)).toEqual([[0, 0], [0, 1], [1, 0], [1, 1, 0]]);
    for (const plan of plans) expect(nodeAt(value.layout, plan.slot)).toEqual({ block: plan.block });
  });

  it("marks a block whose binding has no result yet as reading", () => {
    expect(planBlock(sampleValue(), "errors", { catalog: CATALOG })).toMatchObject({ kind: "draw", reading: true });
  });

  it("shows a block when its state field has a value, and draws the bound data with the mark of a cut", () => {
    const facts = {
      catalog: CATALOG,
      state: { service: "api" },
      bound: { latency: ok(bound("time-series", { points: [{ time: "2026-12-12T00:00:00Z", value: 3 }] }, [{ step: 0, part: "points", limit: 100, total: 250 }])) },
    };
    expect(planBlock(sampleValue(), "latency", facts)).toMatchObject({ kind: "draw", view: "chart.time-series", major: 2, props: { yLabel: "ms" }, cut: { shown: 100, total: 250 } });
  });

  it("shows a block when its binding gave one row or more", () => {
    const rows = ok(bound("table", { rows: [{ id: 1 }] }));
    const none = ok(bound("table", { rows: [] }));
    expect(planBlock(sampleValue(), "note", { catalog: CATALOG, bound: { errors: rows } }).kind).toBe("draw");
    expect(planBlock(sampleValue(), "note", { catalog: CATALOG, bound: { errors: none } }).kind).toBe("hidden");
    expect(planBlock(sampleValue(), "note", { catalog: CATALOG, bound: { errors: err(FAILED) } }).kind).toBe("hidden");
  });

  it("marks a block whose binding failed as missing, with no fallback", () => {
    const plan = planBlock(sampleValue(), "errors", { catalog: CATALOG, bound: { errors: err(FAILED) } });
    expect(plan).toEqual({ kind: "missing", block: "errors", slot: [1, 0], missing: "the binding errors gave no data (source: expected rows, found a time-out)", fallback: "none" });
  });

  it("marks a view that the catalog lacks as missing, with the table of the data as the fallback", () => {
    const value = copyJson(sampleValue()) as unknown as { blocks: Record<string, Record<string, unknown>> };
    value.blocks["picker"] = { view: "map.places", rows: { rows: [{ id: "api" }] }, title: "Places" };
    value.blocks["note"] = { view: "text.card", props: {} };
    const plan = planPage(value as unknown as PageValue, { catalog: CATALOG, bound: { errors: ok(bound("table", { rows: [{ id: 1 }] })) } });
    expect(plan[0]).toEqual({ kind: "missing", block: "picker", slot: [0, 0], missing: "the view map.places: expected the id of a component of the catalog, found map.places", fallback: "table", data: { rows: [{ id: "api" }] }, title: "Places" });
    expect(plan[3]).toMatchObject({ kind: "missing", block: "note", fallback: "none" });
  });

  it("puts the mark of a busy or a failed call on the block that started it", () => {
    expect(planBlock(sampleValue(), "picker", { catalog: CATALOG, calls: { picker: { busy: true } } })).toMatchObject({ kind: "draw", call: { busy: true } });
    expect(planBlock(sampleValue(), "picker", { catalog: CATALOG, calls: { picker: { failed: "metrics.read gave an error" } } })).toMatchObject({ call: { failed: "metrics.read gave an error" } });
    const value = copyJson(sampleValue()) as unknown as { blocks: Record<string, Record<string, unknown>> };
    value.blocks["picker"] = { view: "map.places" };
    expect(planBlock(value as unknown as PageValue, "picker", { catalog: CATALOG, calls: { picker: { busy: true } } })).toMatchObject({ kind: "missing", fallback: "none", call: { busy: true } });
  });
});

describe("the marks of a cut", () => {
  it("gives the limit and the total of one cut", () => {
    expect(cutOf([])).toBeUndefined();
    expect(cutOf([{ step: 0, part: "rows", limit: 10, total: 40 }])).toEqual({ shown: 10, total: 40 });
  });

  it("gives no total after two cuts of one part, and uses the part of the first cut", () => {
    expect(
      cutOf([
        { step: 0, part: "rows", limit: 50, total: 400 },
        { step: 1, part: "links", limit: 3, total: 9 },
        { step: 2, part: "rows", limit: 10, total: 50 },
      ]),
    ).toEqual({ shown: 10 });
  });
});

describe("the state of a page", () => {
  it("gives the initial values and the values that the address keeps", () => {
    expect(initialState(sampleValue())).toEqual({ service: null });
    expect(linkState(sampleValue(), { service: "api", detail: { x: 1 } })).toEqual({ service: "api" });
  });

  it("reads only the link fields of an address that fit their schema", () => {
    expect(readLinkState(sampleValue(), { service: "web", detail: { x: 1 } })).toEqual({ service: "web" });
    expect(readLinkState(sampleValue(), { service: 7 })).toEqual({});
  });

  it("hides a block whose state field is null or absent", () => {
    const block = { view: "table.rows", showIf: { state: "service" } };
    expect(shows(block, { service: null })).toBe(false);
    expect(shows(block, {})).toBe(false);
    expect(shows(block, { service: 0 })).toBe(true);
    expect(shows({ view: "table.rows" }, {})).toBe(true);
  });
});
