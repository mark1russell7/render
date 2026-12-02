import { describe, expect, it } from "vitest";
import {
  LINE_VIEW_START,
  POOL_SHAPE,
  ZOOM_MAX,
  ZOOM_MIN,
  clampCentre,
  faceSideFor,
  hexRing,
  honeycombPlaces,
  honeycombRings,
  lineLayout,
  panAfter,
  poolLayout,
  ringCapacity,
  ringPlace,
  ringPlaces,
  ringSlots,
  spiralLayout,
  zoomAfter,
  type Point,
} from "./geometry.ts";

const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
/** The smallest distance between two places. */
const minGap = (places: readonly Point[]): number => {
  let least = Number.POSITIVE_INFINITY;
  for (let i = 0; i < places.length; i++) {
    for (let j = i + 1; j < places.length; j++) least = Math.min(least, dist(places[i]!, places[j]!));
  }
  return least;
};

describe("a ring", () => {
  it("puts the first circle at the top and turns clockwise", () => {
    const [top, right, bottom, left] = ringPlaces(4, 10);
    expect(top!.x).toBeCloseTo(0);
    expect(top!.y).toBeCloseTo(-10);
    expect(right!.x).toBeCloseTo(10);
    expect(bottom!.y).toBeCloseTo(10);
    expect(left!.x).toBeCloseTo(-10);
    expect(ringPlaces(0, 10)).toEqual([]);
    expect(ringPlace(0, 0, 5).y).toBeCloseTo(-5);
  });

  it("holds as many circles as fit with no overlap, and one more overlaps", () => {
    for (const [radius, circle, gap] of [[50, 20, 0], [80, 40, 8], [100, 10, 2], [30, 25, 5]] as const) {
      const n = ringCapacity(radius, circle, gap);
      expect(minGap(ringPlaces(n, radius))).toBeGreaterThanOrEqual(circle + gap - 1e-9);
      expect(minGap(ringPlaces(n + 1, radius))).toBeLessThan(circle + gap);
    }
    expect(ringCapacity(0, 10)).toBe(1);
    expect(ringCapacity(4, 10), "a circle wider than the ring").toBe(1);
    expect(ringCapacity(10, 20)).toBe(2);
    expect(ringCapacity(10, 0)).toBe(Number.POSITIVE_INFINITY);
  });

  it("overflows into a second ring and then onto pages", () => {
    const options = { radius: 40, circle: 20, gap: 4 };
    const first = ringCapacity(40, 20, 4);
    const second = ringCapacity(64, 20, 4);
    const one = ringSlots(first, options);
    expect(one.pages).toBe(1);
    expect(one.slots.every((s) => s.ring === 0)).toBe(true);
    const two = ringSlots(first + 3, options);
    expect(two.slots.filter((s) => s.ring === 1)).toHaveLength(3);
    expect(two.radii).toEqual([40, 64]);
    expect(minGap(two.slots)).toBeGreaterThanOrEqual(24 - 1e-9);
    const paged = ringSlots(first + second + 2, options);
    expect(paged.perPage).toBe(first + second);
    expect(paged.pages).toBe(2);
    expect(paged.slots.filter((s) => s.page === 1).map((s) => s.ring)).toEqual([0, 0]);
    expect(paged.slots.map((s) => s.index)).toEqual(paged.slots.map((_, i) => i));
    expect(ringSlots(0, options)).toMatchObject({ slots: [], pages: 1 });
    expect(ringSlots(3, { ...options, rings: 1 }).radii).toEqual([40]);
  });
});

describe("a honeycomb", () => {
  it("gives each slot its ring: 1 centre, then 6, 12 and 18 slots", () => {
    expect([0, 1, 6, 7, 18, 19, 36, 37].map(hexRing)).toEqual([0, 1, 1, 2, 2, 3, 3, 4]);
    expect([1, 2, 6, 7, 19, 20].map(honeycombRings)).toEqual([0, 1, 1, 1, 2, 3]);
  });

  it("skips the centre for 2 to 6 circles, and puts the first circle of a ring at the top", () => {
    expect(honeycombPlaces(1, 10)).toEqual([{ x: 0, y: 0 }]);
    const three = honeycombPlaces(3, 10);
    expect(three.every((p) => Math.abs(Math.hypot(p.x, p.y) - 10) < 1e-9)).toBe(true);
    expect(three[0]!.y).toBeCloseTo(-10);
    const seven = honeycombPlaces(7, 10);
    expect(seven[0]).toEqual({ x: 0, y: 0 });
    expect(seven[1]!.y).toBeCloseTo(-10);
  });

  it("keeps two centres one pitch apart or more, for each count", () => {
    for (let count = 2; count <= 60; count++) {
      expect(minGap(honeycombPlaces(count, 10)), `${count}`).toBeGreaterThanOrEqual(10 - 1e-9);
    }
  });

  it("fits the circles in the face, and sizes a face for a circle", () => {
    const side = 236;
    for (const count of [1, 4, 9, 20]) {
      const layout = poolLayout(count, side);
      expect(layout.circle).toBeCloseTo(layout.pitch * POOL_SHAPE.ratio);
      expect(layout.circle).toBeLessThanOrEqual(side * POOL_SHAPE.maxCircle + 1e-9);
      const reach = Math.max(...layout.places.map((p) => Math.hypot(p.x, p.y))) + layout.circle / 2;
      expect(reach).toBeLessThanOrEqual(side * POOL_SHAPE.fill + 1e-9);
    }
    expect(faceSideFor(1, 40, 236)).toBe(236);
    const big = faceSideFor(40, 40, 236);
    expect(big).toBeGreaterThan(236);
    expect(poolLayout(40, big).circle).toBeCloseTo(40);
  });
});

describe("the parent chain", () => {
  it("puts the target at the centre of the spiral, and winds the parents outward with no overlap", () => {
    const side = 236;
    for (const count of [1, 2, 5, 12, 30]) {
      const { circle, places } = spiralLayout(count, side);
      expect(places).toHaveLength(count);
      expect(places[0]).toEqual({ x: 0, y: 0 });
      expect(minGap(places), `${count}`).toBeGreaterThanOrEqual(circle - 1e-9);
      const radii = places.map((p) => Math.hypot(p.x, p.y));
      for (let i = 1; i < radii.length; i++) expect(radii[i]!).toBeGreaterThan(radii[i - 1]!);
      expect(radii.at(-1)! + circle / 2).toBeLessThanOrEqual(side * 0.44 + 1e-9);
    }
    const two = spiralLayout(2, 100).places[1]!;
    expect(two.x).toBeCloseTo(0);
    expect(two.y, "the first parent at the top").toBeLessThan(0);
  });

  it("lays the line with the root first and the target at the centre", () => {
    const { circle, places } = lineLayout(4, 100);
    expect(places.map((p) => Math.round(p.x))).toEqual([-72, -48, -24, 0]);
    expect(circle).toBeCloseTo(24 * 0.86);
    const moved = lineLayout(2, 100, { view: { zoom: 2, panX: 5, panY: -3 }, pitch: 0.1, ratio: 1 });
    expect(moved.places).toEqual([{ x: -15, y: -3 }, { x: 5, y: -3 }]);
    expect(moved.circle).toBe(20);
    expect(lineLayout(0, 100).places).toEqual([]);
  });

  it("keeps the zoom in its range, and zooms in on a wheel step up", () => {
    expect(zoomAfter(1, -100)).toBeGreaterThan(1);
    expect(zoomAfter(1, 100)).toBeLessThan(1);
    expect(zoomAfter(ZOOM_MAX, -10000)).toBe(ZOOM_MAX);
    expect(zoomAfter(ZOOM_MIN, 10000)).toBe(ZOOM_MIN);
  });

  it("pans only after the pointer leaves the tap slop", () => {
    const view = { zoom: 1, panX: 10, panY: 0 };
    const drag = { x: 100, y: 100, panX: 10, panY: 0, moved: false };
    expect(panAfter(view, drag, 102, 101)).toEqual({ view, moved: false });
    expect(panAfter(view, drag, 130, 90)).toEqual({ view: { zoom: 1, panX: 40, panY: -10 }, moved: true });
    expect(panAfter(view, { ...drag, moved: true }, 101, 100).view.panX).toBe(11);
    expect(LINE_VIEW_START).toEqual({ zoom: 1, panX: 0, panY: 0 });
  });
});

describe("the clamp of the face into the viewport", () => {
  const viewport = { width: 800, height: 600 };
  const size = { width: 200, height: 200 };

  it("keeps a centre that fits, and moves a centre near an edge inside the margin", () => {
    expect(clampCentre({ x: 400, y: 300 }, size, viewport)).toEqual({ x: 400, y: 300 });
    expect(clampCentre({ x: 10, y: 590 }, size, viewport)).toEqual({ x: 108, y: 492 });
    expect(clampCentre({ x: 900, y: -50 }, size, viewport, 0)).toEqual({ x: 700, y: 100 });
  });

  it("puts a box larger than the viewport at the margin", () => {
    expect(clampCentre({ x: 50, y: 50 }, { width: 1000, height: 100 }, viewport)).toEqual({ x: 508, y: 58 });
  });
});
