import { describe, expect, it } from "vitest";
import type { ContextAction } from "./actions.ts";
import { closedPool, openChain, openPool, pushGroup } from "./state.ts";
import { faceView } from "./view.ts";

const act = (id: string, extra: Partial<ContextAction> = {}): ContextAction => ({ id, label: id, ...extra });
const group = act("g", { label: "Group", children: [act("g/a"), act("g/b", { current: true }), act("g/c")] });
const tree: readonly ContextAction[] = [act("undo", { icon: "undo" }), group, act("copy")];
const chain = { ancestors: [act("root"), act("doc")], target: act("node") };
const open = openPool(closedPool, "n");

describe("the view of a face", () => {
  it("lays the top level on a ring round the centre, with the tube in the centre and no back circle", () => {
    const view = faceView(tree, open);
    expect(view.layout).toBe("ring");
    expect(view.style).toBe("watch");
    expect(view.circle).toBe(40);
    expect(view.back).toBeUndefined();
    expect(view.circles.map((c) => c.key)).toEqual(["undo", "g", "copy"]);
    expect(view.circles[0]).toMatchObject({ icon: "undo", kind: "action", size: 40 });
    expect(view.circles[0]!.y).toBeLessThan(0);
    const radius = Math.hypot(view.circles[0]!.x, view.circles[0]!.y);
    expect(Math.abs(view.tube.x)).toBeLessThan(radius);
    expect(view.tube.width).toBeLessThan(2 * radius);
    for (const c of view.circles) expect(Math.hypot(c.x, c.y) + c.size / 2).toBeLessThanOrEqual(view.side / 2);
  });

  it("keeps one size for each level, and puts the back circle in the centre of a nested level", () => {
    const top = faceView(tree, open);
    const inner = faceView(tree, pushGroup(open, tree, "g"));
    expect(inner.side).toBe(top.side);
    expect(inner.back).toMatchObject({ key: "back", kind: "back", x: 0 });
    expect(inner.circles.map((c) => c.key)).toEqual(["g/a", "g/b", "g/c"]);
    expect(inner.circles.map((c) => c.current)).toEqual([false, true, false]);
  });

  it("draws the bar as a row of labelled buttons", () => {
    const view = faceView(tree, pushGroup(open, tree, "g"), { settings: { style: "bar", hierarchy: "spiral" } });
    expect(view.layout).toBe("row");
    expect(view.side).toBe(0);
    expect(view.back?.key).toBe("back");
    expect(view.circles.map((c) => c.label)).toEqual(["g/a", "g/b", "g/c"]);
  });

  it("lays the pill face in the flow, as the bar, with the back item first", () => {
    const view = faceView(tree, pushGroup(open, tree, "g"), { settings: { style: "pill", hierarchy: "spiral" } });
    expect(view.style).toBe("pill");
    expect(view.layout).toBe("row");
    expect(view.side).toBe(0);
    expect(view.pages).toBe(1);
    expect(view.back?.key).toBe("back");
    expect(view.circles.map((c) => c.label)).toEqual(["g/a", "g/b", "g/c"]);
  });

  it("gives the standard style larger circles on the same ring layout", () => {
    const view = faceView(tree, open, { settings: { style: "standard", hierarchy: "spiral" } });
    expect(view.layout).toBe("ring");
    expect(view.circle).toBe(64);
    expect(view.side).toBeGreaterThan(faceView(tree, open).side);
  });

  it("shows the chain circle at the top level, and the chain as a spiral or a line", () => {
    expect(faceView(tree, open, { chain }).circles.at(-1)?.kind).toBe("chain");
    const spiral = faceView(tree, openChain(open), { chain });
    expect(spiral.back?.kind).toBe("back");
    expect(spiral.circles.map((c) => c.chainIndex)).toEqual([0, 1, -1]);
    const target = spiral.circles.find((c) => c.current);
    expect(target).toMatchObject({ x: 0, y: 0, label: "node", kind: "ancestor" });
    const line = faceView(tree, openChain(open), { chain, settings: { style: "watch", hierarchy: "line" } });
    expect(line.circles.map((c) => c.y)).toEqual([0, 0, 0]);
    expect(line.circles.map((c) => Math.sign(c.x))).toEqual([-1, -1, 0]);
    const panned = faceView(tree, openChain(open), {
      chain,
      settings: { style: "watch", hierarchy: "line" },
      lineView: { zoom: 1, panX: 10, panY: 0 },
    });
    expect(panned.circles.at(-1)?.x).toBe(10);
  });

  it("shows only the back circle for the chain step when the host gives no chain", () => {
    const view = faceView(tree, openChain(open));
    expect(view.circles).toEqual([]);
    expect(view.back?.kind).toBe("back");
  });

  it("puts the overflow on pages, and keeps the page in its range", () => {
    const many = Array.from({ length: 60 }, (_, i) => act(`a${i}`));
    const first = faceView(many, open);
    expect(first.pages).toBeGreaterThan(1);
    const keys = new Set<string>();
    for (let page = 0; page < first.pages; page++) {
      const view = faceView(many, open, { page });
      expect(view.page).toBe(page);
      for (const c of view.circles) keys.add(c.key);
    }
    expect(keys.size).toBe(60);
    expect(faceView(many, open, { page: 99 }).page).toBe(first.pages - 1);
    expect(faceView(many, open, { page: -3 }).page).toBe(0);
  });
});
