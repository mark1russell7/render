import { overlapOf } from "@mark1russell7/layout-contract";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { ItemKind } from "./items.ts";
import {
  PILL_METRICS,
  type PillRect,
  type RoomBox,
  overlayRoom,
  pillLayout,
  pillMetrics,
  pillWidth,
  roomMeasures,
  swellRect,
} from "./pill.ts";

// Two rectangles share an area when they overlap on both axes. Two rectangles that only touch share no area.
const shareArea = (a: PillRect, b: PillRect): boolean => {
  const o = overlapOf(a, b);
  return o.x > 0 && o.y > 0;
};

// A text width of 7 pixels for each character, as a fixed font.
const mono = (label: string): number => label.length * 7;
const item = (key: string, label = key, icon?: string, kind: ItemKind = "action") => ({ key, kind, label, ...(icon === undefined ? {} : { icon }) });

const arbItems = fc.array(
  fc.record({ key: fc.uuid(), kind: fc.constantFrom<ItemKind>("back", "group", "action", "chain"), label: fc.string({ maxLength: 40 }), icon: fc.option(fc.string({ minLength: 1, maxLength: 2 }), { nil: undefined }) }),
  { maxLength: 30 },
).map((items) => items.map(({ icon, ...rest }) => (icon === undefined ? rest : { ...rest, icon })));
const arbWidth = fc.integer({ min: 0, max: 1600 });
const arbRect = fc.record({ x: fc.integer({ min: -500, max: 2000 }), y: fc.integer({ min: -500, max: 2000 }), w: fc.integer({ min: 0, max: 800 }), h: fc.integer({ min: 0, max: 800 }) });

describe("the width of a pill", () => {
  it("adds the padding, the icon, the gap after the icon and the label", () => {
    expect(pillWidth(item("a", "Open"), mono)).toBe(2 * PILL_METRICS.padX + 28);
    expect(pillWidth(item("a", "Open", "▣"), mono)).toBe(2 * 12 + 16 + 6 + 28);
    expect(pillWidth(item("a", "", "▣"), mono)).toBe(2 * 12 + 16);
  });

  it("reads a bad width of the host as 0, and bad metrics as the defaults", () => {
    expect(pillWidth(item("a", "Open"), () => Number.NaN)).toBe(24);
    expect(pillMetrics({ height: -1, gap: Number.POSITIVE_INFINITY, padX: 4 })).toEqual({ ...PILL_METRICS, padX: 4 });
  });
});

describe("the rows of pills", () => {
  it("puts the pills in rows in their order, and starts a row when the next pill does not fit", () => {
    // Each pill is 24 + 7 * 4 = 52 wide. Two pills and a gap take 112, so a row of 120 holds two.
    const layout = pillLayout([item("a", "Open"), item("b", "Copy"), item("c", "Pins")], { maxWidth: 120, measure: mono });
    expect(layout.pills.map((p) => [p.key, p.rect])).toEqual([
      ["a", { x: 0, y: 0, w: 52, h: 32 }],
      ["b", { x: 60, y: 0, w: 52, h: 32 }],
      ["c", { x: 0, y: 40, w: 52, h: 32 }],
    ]);
    expect(layout.size).toEqual({ width: 112, height: 72 });
    expect(layout.rows).toBe(2);
  });

  it("gives an empty block for no item, and keeps the kind of each item", () => {
    expect(pillLayout([], { maxWidth: 300, measure: mono })).toEqual({ size: { width: 0, height: 0 }, pills: [], rows: 0 });
    expect(pillLayout([item("back", "Back", "←", "back")], { maxWidth: 300, measure: mono }).pills[0]?.kind).toBe("back");
  });

  it("gives a pill wider than the row the width of the row", () => {
    const layout = pillLayout([item("a", "x".repeat(100))], { maxWidth: 200, measure: mono });
    expect(layout.pills[0]?.rect.w).toBe(200);
  });

  it("keeps each pill inside the row width, with no overlap, in reading order (property)", async () => {
    await fc.assert(
      fc.property(arbItems, arbWidth, (items, maxWidth) => {
        const layout = pillLayout(items, { maxWidth, measure: mono });
        expect(layout.pills.map((p) => p.key)).toEqual(items.map((i) => i.key));
        for (const [i, p] of layout.pills.entries()) {
          expect(p.rect.x).toBeGreaterThanOrEqual(0);
          expect(p.rect.x + p.rect.w).toBeLessThanOrEqual(Math.max(maxWidth, 0) + 1e-9);
          expect(p.rect.x + p.rect.w).toBeLessThanOrEqual(layout.size.width + 1e-9);
          expect(p.rect.y + p.rect.h).toBeLessThanOrEqual(layout.size.height + 1e-9);
          for (const q of layout.pills.slice(i + 1)) expect(shareArea(p.rect, q.rect)).toBe(false);
          const next = layout.pills[i + 1];
          expect(next === undefined || next.rect.y > p.rect.y || (next.rect.y === p.rect.y && next.rect.x > p.rect.x) || p.rect.w === 0).toBe(true);
        }
      }),
    );
  });

  it("uses fewer rows or the same rows for a wider row (property)", async () => {
    await fc.assert(
      fc.property(arbItems, arbWidth, fc.integer({ min: 0, max: 800 }), (items, maxWidth, more) => {
        const narrow = pillLayout(items, { maxWidth, measure: mono });
        const wide = pillLayout(items, { maxWidth: maxWidth + more, measure: mono });
        expect(wide.rows).toBeLessThanOrEqual(narrow.rows);
      }),
    );
  });
});

describe("the swelled box of a node", () => {
  it("keeps the content at the top and puts the block under it, with a pad round the block", () => {
    expect(swellRect({ x: 10, y: 20, w: 200, h: 40 }, { width: 112, height: 72 })).toEqual({ x: 10, y: 20, w: 200, h: 40 + 72 + 16 });
    expect(swellRect({ x: 10, y: 20, w: 100, h: 40 }, { width: 112, height: 72 }, { pad: 4 })).toEqual({ x: 10, y: 20, w: 120, h: 40 + 72 + 8 });
  });

  it("gives the node itself for an empty block", () => {
    expect(swellRect({ x: 1, y: 2, w: 3, h: 4 }, { width: 0, height: 0 })).toEqual({ x: 1, y: 2, w: 3, h: 4 });
  });

  it("contains the node: the same corner, no narrower and no shorter (property)", async () => {
    await fc.assert(
      fc.property(arbRect, fc.record({ width: fc.integer({ min: 0, max: 900 }), height: fc.integer({ min: 0, max: 900 }) }), (node, block) => {
        const s = swellRect(node, block);
        expect([s.x, s.y]).toEqual([node.x, node.y]);
        expect(s.w).toBeGreaterThanOrEqual(node.w);
        expect(s.h).toBeGreaterThanOrEqual(node.h);
      }),
    );
  });
});

describe("the policy overlay", () => {
  const viewport: PillRect = { x: 0, y: 0, w: 390, h: 844 };
  const boxes: RoomBox[] = [
    { id: "a", rect: { x: 0, y: 0, w: 180, h: 60 } },
    { id: "b", rect: { x: 200, y: 0, w: 180, h: 60 } },
    { id: "c", rect: { x: 0, y: 80, w: 180, h: 60 } },
  ];

  it("moves no other box, and keeps the swelled box inside the viewport", () => {
    const room = overlayRoom(boxes, "b", { x: 200, y: 0, w: 260, h: 200 }, viewport);
    expect(room.moved).toEqual([]);
    expect(room.swelled).toEqual({ x: 130, y: 0, w: 260, h: 200 });
    expect(roomMeasures(boxes, "b", room)).toEqual({ moved: 0, distance: 0, overlap: 2 });
  });

  it("gives a box larger than the viewport the size of the viewport", () => {
    expect(overlayRoom(boxes, "a", { x: -40, y: 10, w: 900, h: 900 }, viewport).swelled).toEqual(viewport);
  });

  it("moves 0 other boxes and keeps the box in the viewport, for each layout (property)", async () => {
    const arbBoxes = fc.uniqueArray(fc.record({ id: fc.string({ minLength: 1, maxLength: 6 }), rect: arbRect }), { selector: (b) => b.id, maxLength: 20 });
    await fc.assert(
      fc.property(arbBoxes, arbRect, arbRect, (layout, wanted, view) => {
        const id = layout[0]?.id ?? "none";
        const room = overlayRoom(layout, id, wanted, view);
        expect(roomMeasures(layout, id, room)).toMatchObject({ moved: 0, distance: 0 });
        expect(room.boxes).toEqual(layout);
        expect(room.swelled.w).toBeLessThanOrEqual(Math.max(wanted.w, 0));
        expect(room.swelled.w).toBe(Math.min(wanted.w, view.w));
        expect(room.swelled.x).toBeGreaterThanOrEqual(Math.min(view.x, view.x + view.w - room.swelled.w));
        expect(room.swelled.x + room.swelled.w).toBeLessThanOrEqual(Math.max(view.x + view.w, wanted.x + wanted.w));
      }),
    );
  });
});

describe("the measures of a room", () => {
  it("counts the moved boxes, the distance of their moves and the boxes under the swelled box", () => {
    const before: RoomBox[] = [
      { id: "n", rect: { x: 0, y: 0, w: 100, h: 50 } },
      { id: "a", rect: { x: 0, y: 60, w: 100, h: 50 } },
      { id: "b", rect: { x: 0, y: 120, w: 100, h: 50 } },
    ];
    const room = {
      swelled: { x: 0, y: 0, w: 100, h: 130 },
      boxes: [before[0]!, { id: "a", rect: { x: 0, y: 140, w: 100, h: 50 } }, { id: "b", rect: { x: 0, y: 200, w: 100, h: 50 } }],
      moved: ["a", "b"],
    };
    expect(roomMeasures(before, "n", room)).toEqual({ moved: 2, distance: 160, overlap: 0 });
  });

  it("counts two boxes that only touch as no overlap", () => {
    const before: RoomBox[] = [
      { id: "n", rect: { x: 0, y: 0, w: 10, h: 10 } },
      { id: "touch", rect: { x: 10, y: 0, w: 10, h: 10 } },
      { id: "corner", rect: { x: 9, y: 9, w: 10, h: 10 } },
    ];
    expect(roomMeasures(before, "n", { boxes: before, swelled: before[0]!.rect, moved: [] }).overlap).toBe(1);
  });
});
