// The geometry of a face as pure functions. Each place is the centre of a circle, relative to the centre of the face.
// The y axis goes down, as on a screen. Thus an angle that increases turns clockwise, and the angle -π/2 is the top.

/** A point. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A size. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** The angle of the top of a ring. */
export const TOP_ANGLE: number = -Math.PI / 2;

/** This function gives the place of circle `index` of `count` circles on a ring of radius `radius`. */
export function ringPlace(index: number, count: number, radius: number, startAngle: number = TOP_ANGLE): Point {
  const angle = startAngle + (2 * Math.PI * index) / Math.max(1, count);
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

/** This function gives the places of `count` circles on a ring, spread evenly, the first circle at `startAngle`. */
export function ringPlaces(count: number, radius: number, startAngle: number = TOP_ANGLE): Point[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => ringPlace(i, count, radius, startAngle));
}

/**
 * This function gives the number of circles of diameter `circle` that fit on a ring of radius `radius` with no
 * overlap. Two neighbours keep `gap` between them. A ring always holds one circle.
 */
export function ringCapacity(radius: number, circle: number, gap = 0): number {
  const span = circle + gap;
  if (radius <= 0 || span > 2 * radius) return 1;
  if (span <= 0) return Number.POSITIVE_INFINITY;
  return Math.max(1, Math.floor(Math.PI / Math.asin(span / (2 * radius)) + 1e-9));
}

/** The options of `ringSlots`. */
export interface RingOptions {
  /** The radius of the first ring. */
  readonly radius: number;
  /** The diameter of a circle. */
  readonly circle: number;
  /** The space between two circles, on a ring and between two rings. The default is 0. */
  readonly gap?: number;
  /** The number of rings of a page. The default is 2. */
  readonly rings?: number;
  /** The angle of the first circle of each ring. The default is the top. */
  readonly startAngle?: number;
}

/** The place of one circle in a layout of rings and pages. */
export interface RingSlot extends Point {
  readonly index: number;
  /** The page of the circle, from 0. */
  readonly page: number;
  /** The ring of the circle on its page, from 0 (the inner ring). */
  readonly ring: number;
}

/** A layout of rings and pages. */
export interface RingLayout {
  readonly slots: readonly RingSlot[];
  /** The number of circles of a full page. */
  readonly perPage: number;
  /** The number of pages. An empty layout has one page. */
  readonly pages: number;
  /** The radius of each ring of a page. */
  readonly radii: readonly number[];
}

/**
 * This function lays `count` circles on rings. The inner ring fills first, and the overflow goes into the next ring.
 * When the rings of a page are full, the overflow goes onto the next page. The circles of each ring spread evenly.
 */
export function ringSlots(count: number, options: RingOptions): RingLayout {
  const gap = options.gap ?? 0;
  const ringCount = Math.max(1, Math.floor(options.rings ?? 2));
  const radii = Array.from({ length: ringCount }, (_, k) => options.radius + k * (options.circle + gap));
  const capacities = radii.map((r) => ringCapacity(r, options.circle, gap));
  const perPage = capacities.reduce((a, b) => a + b, 0);
  const total = Math.max(0, Math.floor(count));
  const pages = Math.max(1, Math.ceil(total / perPage));
  const slots: RingSlot[] = [];
  for (let page = 0; page < pages; page++) {
    let left = Math.min(perPage, total - page * perPage);
    for (let ring = 0; ring < ringCount && left > 0; ring++) {
      const onRing = Math.min(capacities[ring] ?? 1, left);
      const radius = radii[ring] ?? 0;
      for (let i = 0; i < onRing; i++) {
        const place = ringPlace(i, onRing, radius, options.startAngle);
        slots.push({ index: slots.length, page, ring, x: place.x, y: place.y });
      }
      left -= onRing;
    }
  }
  return { slots, perPage, pages, radii };
}

/** The shape of a honeycomb pool. Each value is a fraction. */
export interface PoolShape {
  /** The reach of the outer circles, as a fraction of the side of the face. */
  readonly fill: number;
  /** The diameter of a circle as a fraction of the pitch. A value under 1 keeps a gap. */
  readonly ratio: number;
  /** The largest circle, as a fraction of the side of the face. */
  readonly maxCircle: number;
}

/** The default shape of a honeycomb pool. */
export const POOL_SHAPE: PoolShape = Object.freeze({ fill: 0.4, ratio: 0.86, maxCircle: 0.2 });

/** This function gives the ring of honeycomb slot `i`: 0 for the centre, and ring k holds 6k slots. */
export function hexRing(i: number): number {
  return i <= 0 ? 0 : Math.ceil((Math.sqrt(1 + (4 * i) / 3) - 1) / 2);
}

/** The slot shift: 2 to 6 circles skip the centre and use ring 1 only. */
const shiftOf = (count: number): number => (count > 1 && count <= 6 ? 1 : 0);

/** This function gives the number of the outer ring of a honeycomb of `count` circles. */
export function honeycombRings(count: number): number {
  const used = Math.max(1, count) + shiftOf(count);
  return hexRing(used - 1);
}

/**
 * This function gives the places of `count` circles on honeycomb rings with the distance `pitch` between rings. Ring
 * 0 is the centre, and ring k holds 6k circles on a circle of radius k times the pitch. Two centres are one pitch apart
 * or more. The first circle of each ring is at the top. The circles of the outer ring spread evenly.
 */
export function honeycombPlaces(count: number, pitch: number): Point[] {
  const shift = shiftOf(count);
  const used = count + shift;
  const out: Point[] = [];
  for (let slot = 0; slot < count; slot++) {
    const i = slot + shift;
    const k = hexRing(i);
    const first = 1 + 3 * k * (k - 1);
    const slots = Math.max(1, Math.min(6 * k, used - first));
    const angle = TOP_ANGLE + (2 * Math.PI * (i - first)) / slots;
    out.push(k === 0 ? { x: 0, y: 0 } : { x: Math.cos(angle) * k * pitch, y: Math.sin(angle) * k * pitch });
  }
  return out;
}

/** A layout of circles of one size. */
export interface CircleLayout {
  /** The diameter of each circle. */
  readonly circle: number;
  /** The places of the circles. */
  readonly places: readonly Point[];
}

/** A honeycomb layout. */
export interface PoolLayout extends CircleLayout {
  /** The distance between two rings. */
  readonly pitch: number;
}

/** This function lays `count` circles as a honeycomb in a face of side `side`. The circles are as large as fits. */
export function poolLayout(count: number, side: number, shape: PoolShape = POOL_SHAPE): PoolLayout {
  const rings = honeycombRings(count);
  const pitch = Math.min((side * shape.fill) / (rings + shape.ratio / 2), (side * shape.maxCircle) / shape.ratio);
  return { pitch, circle: pitch * shape.ratio, places: honeycombPlaces(count, pitch) };
}

/** This function gives the side of a face that holds `count` circles of diameter `circle`, and `minSide` or more. */
export function faceSideFor(count: number, circle: number, minSide = 0, shape: PoolShape = POOL_SHAPE): number {
  const need = (circle * (honeycombRings(count) + shape.ratio / 2)) / (shape.ratio * shape.fill);
  return Math.max(minSide, need);
}

/** The shape of a spiral. The lengths are in circles. */
export interface SpiralShape {
  /** The radius of the first parent, in circles. A value over 1 keeps the first parent clear of the centre. */
  readonly inner: number;
  /** The radius that one turn adds, in circles. It is also the arc between two neighbours. */
  readonly gap: number;
  /** The reach of the outer circle, as a fraction of the side of the face. */
  readonly fill: number;
  /** The largest circle, as a fraction of the side of the face. */
  readonly maxCircle: number;
}

/** The default shape of a spiral. */
export const SPIRAL_SHAPE: SpiralShape = Object.freeze({ inner: 1.1, gap: 1.12, fill: 0.44, maxCircle: 0.2 });

/**
 * This function lays the parent chain on an Archimedean spiral, r = inner + b·θ, in a face of side `side`. Place 0 is
 * the target at the centre. Place k is parent k, outward to the root. Each place is `gap` circles of arc from the
 * last, and one turn adds `gap` circles to the radius. Thus the turns do not touch.
 */
export function spiralLayout(count: number, side: number, shape: SpiralShape = SPIRAL_SHAPE): CircleLayout {
  const b = shape.gap / (2 * Math.PI);
  const angleOf = (steps: number): number =>
    (Math.sqrt(shape.inner * shape.inner + 2 * b * shape.gap * steps) - shape.inner) / b;
  const reach = count <= 1 ? 0.5 : shape.inner + b * angleOf(Math.max(0, count - 2)) + 0.5;
  const circle = Math.min((side * shape.fill) / reach, side * shape.maxCircle);
  const places: Point[] = [];
  for (let order = 0; order < count; order++) {
    if (order === 0) {
      places.push({ x: 0, y: 0 });
      continue;
    }
    const theta = angleOf(order - 1);
    const r = circle * (shape.inner + b * theta);
    places.push({ x: Math.cos(TOP_ANGLE + theta) * r, y: Math.sin(TOP_ANGLE + theta) * r });
  }
  return { circle, places };
}

/** The view of the line: its zoom and its pan. */
export interface LineView {
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
}

/** The start view of the line. */
export const LINE_VIEW_START: LineView = Object.freeze({ zoom: 1, panX: 0, panY: 0 });

/** The options of `lineLayout`. */
export interface LineOptions {
  /** The distance between two circles, as a fraction of the side of the face. The default is 0.24. */
  readonly pitch?: number;
  /** The diameter of a circle as a fraction of the pitch. The default is 0.86. */
  readonly ratio?: number;
  /** The view. The default is the start view. */
  readonly view?: LineView;
}

/**
 * This function lays the parent chain on one line, in a face of side `side`. Slot 0 is the root. The last slot is the
 * target, at the centre of the face at zoom 1 with no pan.
 */
export function lineLayout(count: number, side: number, options: LineOptions = {}): CircleLayout {
  const view = options.view ?? LINE_VIEW_START;
  const pitch = side * (options.pitch ?? 0.24) * view.zoom;
  const places = Array.from({ length: Math.max(0, count) }, (_, slot) => ({
    x: (slot - (count - 1)) * pitch + view.panX,
    y: view.panY,
  }));
  return { circle: pitch * (options.ratio ?? 0.86), places };
}

/** The smallest zoom of the line. */
export const ZOOM_MIN = 0.35;
/** The largest zoom of the line. */
export const ZOOM_MAX = 3;

/** This function gives the zoom after a wheel step. A negative `deltaY` zooms in. The zoom stays in its range. */
export function zoomAfter(zoom: number, deltaY: number, min: number = ZOOM_MIN, max: number = ZOOM_MAX): number {
  return Math.min(max, Math.max(min, zoom * Math.exp(-deltaY * 0.0015)));
}

/** A drag of the line: the point and the pan at its start, and if it moved past the tap slop. */
export interface LineDrag {
  readonly x: number;
  readonly y: number;
  readonly panX: number;
  readonly panY: number;
  readonly moved: boolean;
}

/** The travel of the pointer, in pixels, that changes a press into a pan. */
export const PAN_SLOP = 4;

/** This function gives the view after the pointer moves to (`x`, `y`) in a drag. A drag that moved is not a tap. */
export function panAfter(
  view: LineView,
  drag: LineDrag,
  x: number,
  y: number,
  slop: number = PAN_SLOP,
): { readonly view: LineView; readonly moved: boolean } {
  const dx = x - drag.x;
  const dy = y - drag.y;
  const moved = drag.moved || Math.hypot(dx, dy) > slop;
  return { view: moved ? { ...view, panX: drag.panX + dx, panY: drag.panY + dy } : view, moved };
}

/**
 * This function moves the centre of a box of size `size` into the viewport, with `margin` at each edge. A box that is
 * larger than the viewport keeps its top left corner at the margin.
 */
export function clampCentre(centre: Point, size: Size, viewport: Size, margin = 8): Point {
  const axis = (c: number, half: number, span: number): number => {
    const low = margin + half;
    const high = span - margin - half;
    return high < low ? low : Math.min(high, Math.max(low, c));
  };
  return {
    x: axis(centre.x, size.width / 2, viewport.width),
    y: axis(centre.y, size.height / 2, viewport.height),
  };
}
