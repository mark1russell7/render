// The pill face of a pool as pure functions: the clicked box grows, and it holds the items of the level as rows of pills.
// A click gives a size request (`pillLayout`, `swellRect`). The host answers it with a room policy (`Room`). The core has
// the policy `overlayRoom` and the measures of each policy (`roomMeasures`). The core has no DOM and no layout engine.
import type { Size } from "./geometry.ts";
import type { ItemKind, PoolItem } from "./items.ts";

/**
 * A rectangle: its top-left corner, its width `w` and its height `h`. The y axis goes down. It has the shape of `Rect` of
 * `@mark1russell7/layout-contract`, so a host gives the boxes of its layout with no conversion.
 */
export interface PillRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The sizes of a pill, in pixels. */
export interface PillMetrics {
  /** The height of a pill. */
  readonly height: number;
  /** The space between the label and each end of a pill. */
  readonly padX: number;
  /** The width of the icon of a pill. A pill with no icon has no icon space. */
  readonly iconWidth: number;
  /** The space between the icon and the label. */
  readonly iconGap: number;
  /** The space between two pills of a row. */
  readonly gap: number;
  /** The space between two rows. */
  readonly rowGap: number;
}

/** The default sizes of a pill: a height of 32, as a touch target of 32 by 32 or more. */
export const PILL_METRICS: PillMetrics = Object.freeze({ height: 32, padX: 12, iconWidth: 16, iconGap: 6, gap: 8, rowGap: 8 });

/** The options of `pillLayout`. */
export interface PillLayoutOptions {
  /** The width of a row. A pill wider than a row gets the width of the row, and the host clips its label. */
  readonly maxWidth: number;
  /** This function gives the width of a label in pixels. The host gives the text widths of its font, for example from typeset. */
  readonly measure: (label: string) => number;
  readonly metrics?: Partial<PillMetrics>;
}

/** One placed pill: the key and the kind of its item, and its box relative to the top-left corner of the block. */
export interface PlacedPill {
  readonly key: string;
  readonly kind: ItemKind;
  readonly rect: PillRect;
}

/** The block of pills of a level: the size that the pills need, and each pill. */
export interface PillLayout {
  readonly size: Size;
  readonly pills: readonly PlacedPill[];
  /** The number of rows. */
  readonly rows: number;
}

const finite = (value: number, fallback: number): number => (Number.isFinite(value) && value >= 0 ? value : fallback);

/** This function gives the metrics with each absent or bad value replaced by its default. */
export function pillMetrics(metrics: Partial<PillMetrics> = {}): PillMetrics {
  const d = PILL_METRICS;
  return {
    height: finite(metrics.height ?? d.height, d.height),
    padX: finite(metrics.padX ?? d.padX, d.padX),
    iconWidth: finite(metrics.iconWidth ?? d.iconWidth, d.iconWidth),
    iconGap: finite(metrics.iconGap ?? d.iconGap, d.iconGap),
    gap: finite(metrics.gap ?? d.gap, d.gap),
    rowGap: finite(metrics.rowGap ?? d.rowGap, d.rowGap),
  };
}

/** This function gives the width of the pill of an item, before the limit of the row. */
export function pillWidth(item: Pick<PoolItem, "label" | "icon">, measure: (label: string) => number, metrics: PillMetrics = PILL_METRICS): number {
  const text = finite(measure(item.label), 0);
  const icon = item.icon === undefined || item.icon === "" ? 0 : metrics.iconWidth + (item.label === "" ? 0 : metrics.iconGap);
  return 2 * metrics.padX + icon + text;
}

/**
 * This function puts the items of a level in rows of pills, in the order of the items. A row ends when the next pill
 * does not fit in `maxWidth`. Each row has at least one pill. The size is the width of the widest row and the height of the rows.
 */
export function pillLayout(items: readonly Pick<PoolItem, "key" | "kind" | "label" | "icon">[], options: PillLayoutOptions): PillLayout {
  const m = pillMetrics(options.metrics);
  const maxWidth = Math.max(0, finite(options.maxWidth, 0));
  const pills: PlacedPill[] = [];
  let x = 0;
  let row = 0;
  let width = 0;
  for (const item of items) {
    const w = Math.min(maxWidth, pillWidth(item, options.measure, m));
    if (x > 0 && x + w > maxWidth) {
      row += 1;
      x = 0;
    }
    pills.push({ key: item.key, kind: item.kind, rect: { x, y: row * (m.height + m.rowGap), w, h: m.height } });
    width = Math.max(width, x + w);
    x += w + m.gap;
  }
  const rows = pills.length === 0 ? 0 : row + 1;
  return { size: { width, height: rows === 0 ? 0 : rows * m.height + (rows - 1) * m.rowGap }, pills, rows };
}

/** The options of `swellRect`. */
export interface SwellOptions {
  /** The space round the block of pills, inside the box. The default is 8. */
  readonly pad?: number;
}

/**
 * This function gives the wanted box of a node that holds a block of pills. The content of the node stays at the top.
 * The block goes under it, with `pad` round it. The box keeps its top-left corner, and its width is at least the width of the node.
 */
export function swellRect(node: PillRect, block: Size, options: SwellOptions = {}): PillRect {
  const pad = finite(options.pad ?? 8, 8);
  if (block.width <= 0 || block.height <= 0) return { ...node };
  return { x: node.x, y: node.y, w: Math.max(node.w, block.width + 2 * pad), h: node.h + block.height + 2 * pad };
}

/** One box of a layout: its id and its rectangle. */
export interface RoomBox {
  readonly id: string;
  readonly rect: PillRect;
}

/** The answer of a room policy: each box of the layout with its new rectangle, the swelled box, and the ids of the moved boxes. */
export interface RoomResult {
  readonly boxes: readonly RoomBox[];
  readonly swelled: PillRect;
  readonly moved: readonly string[];
}

/**
 * A room policy: it takes the boxes of a layout, the id of the node, its wanted box and the viewport, and gives the room.
 * The host gives the policy. The core has `overlayRoom`. A push policy and a reflow policy live with a layout engine.
 */
export type Room = (boxes: readonly RoomBox[], id: string, wanted: PillRect, viewport: PillRect) => RoomResult;

/**
 * This function is the policy `overlay`: the swelled box goes above the layout, and no other box moves. The box moves only
 * to stay inside the viewport, and a box larger than the viewport gets the size of the viewport.
 */
export const overlayRoom: Room = (boxes, _id, wanted, viewport) => {
  const w = Math.min(wanted.w, viewport.w);
  const h = Math.min(wanted.h, viewport.h);
  const x = Math.min(Math.max(wanted.x, viewport.x), viewport.x + viewport.w - w);
  const y = Math.min(Math.max(wanted.y, viewport.y), viewport.y + viewport.h - h);
  return { boxes: boxes.map((box) => ({ id: box.id, rect: { ...box.rect } })), swelled: { x, y, w, h }, moved: [] };
};

/** This function tells if two rectangles share an area. Two rectangles that only touch share no area. */
export function rectsOverlap(a: PillRect, b: PillRect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** The measures of a room. A host compares its policies by these measures, and keeps the policy with the least move and no overlap. */
export interface RoomMeasures {
  /** The number of boxes, other than the node, with a new place or size. */
  readonly moved: number;
  /** The sum of the moves of the top-left corners of those boxes, in pixels. */
  readonly distance: number;
  /** The number of boxes, other than the node, that the swelled box covers. */
  readonly overlap: number;
}

/** This function gives the measures of a room against the layout before it. A box that is not in the room counts as not moved. */
export function roomMeasures(before: readonly RoomBox[], id: string, room: RoomResult): RoomMeasures {
  const after = new Map(room.boxes.map((box) => [box.id, box.rect] as const));
  let moved = 0;
  let distance = 0;
  let overlap = 0;
  for (const box of before) {
    if (box.id === id) continue;
    const now = after.get(box.id) ?? box.rect;
    const dx = now.x - box.rect.x;
    const dy = now.y - box.rect.y;
    if (dx !== 0 || dy !== 0 || now.w !== box.rect.w || now.h !== box.rect.h) {
      moved += 1;
      distance += Math.hypot(dx, dy);
    }
    if (rectsOverlap(room.swelled, now)) overlap += 1;
  }
  return { moved, distance, overlap };
}
