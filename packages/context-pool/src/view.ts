// The view of a face as data: the place and the size of each circle, the tube and the back circle. A shell draws it.
// This module has no DOM, thus a test examines the view with no browser.
import { type ContextAction, levelCapacity } from "./actions.ts";
import {
  type LineView,
  type Point,
  LINE_VIEW_START,
  lineLayout,
  ringCapacity,
  ringSlots,
  spiralLayout,
} from "./geometry.ts";
import { type ChainEntry, type ItemKind, type PoolCircleNames, type PoolItem, chainItems, circleNames, levelItems } from "./items.ts";
import { type PoolSettings, DEFAULT_SETTINGS } from "./settings.ts";
import { type PoolState, isChainPath } from "./state.ts";

/** The parent chain of the target. */
export interface PoolChain {
  /** The ancestors of the target, the root first. */
  readonly ancestors: readonly ChainEntry[];
  readonly target: ChainEntry;
}

/** One circle of a face, with its place relative to the centre of the face. */
export interface FaceCircle extends Point {
  readonly key: string;
  /** The kind of the circle. `ancestor` is a circle of the parent chain. */
  readonly kind: ItemKind | "ancestor";
  readonly label: string;
  readonly icon?: string;
  readonly current: boolean;
  readonly disabled: boolean;
  /** The diameter of the circle. */
  readonly size: number;
  /** The action of the circle, for an action or a group. */
  readonly action?: ContextAction;
  /** The ancestor index of a chain circle: the root is 0 and the target is -1. */
  readonly chainIndex?: number;
}

/** The view of a face. */
export interface FaceView {
  readonly style: PoolSettings["style"];
  /** The layout: `ring` for the round face, `row` for the bar and the pill face. */
  readonly layout: "ring" | "row";
  /** The side of the square that holds the face. The bar and the pill face have the side 0. */
  readonly side: number;
  /** The diameter of a circle. */
  readonly circle: number;
  /** The box of the tube, relative to the centre of the face. */
  readonly tube: Point & { readonly width: number };
  /** The back circle, when the level is below the top level. */
  readonly back?: FaceCircle;
  /** The circles of the current page. The back circle is not one of them. */
  readonly circles: readonly FaceCircle[];
  /** The current page, from 0. */
  readonly page: number;
  /** The number of pages of the level. */
  readonly pages: number;
}

/** The options of `faceView`. */
export interface FaceViewOptions extends PoolCircleNames {
  readonly settings?: PoolSettings;
  /** The parent chain. With a chain, the top level shows the chain circle. */
  readonly chain?: PoolChain;
  /** The diameter of a circle. The default is 40, and 64 for the style `standard`. */
  readonly circle?: number;
  /** The space between two circles. The default is 8. */
  readonly gap?: number;
  /** The page of the level. The default is 0. */
  readonly page?: number;
  /** The view of the line of the parent chain. */
  readonly lineView?: LineView;
}

const fromItem = (item: PoolItem, place: Point, size: number): FaceCircle => ({
  key: item.key,
  kind: item.kind,
  label: item.label,
  ...(item.icon === undefined ? {} : { icon: item.icon }),
  current: item.current,
  disabled: item.disabled,
  size,
  x: place.x,
  y: place.y,
  ...(item.action === undefined ? {} : { action: item.action }),
});

/**
 * This function gives the view of the current level. The face has one size for all the levels of the tree. The circles
 * of a level go on rings round the centre, and the tube and the back circle go in the centre. The chain level lays the
 * parent chain as a spiral or as a line.
 */
export function faceView(
  tree: readonly ContextAction[],
  state: PoolState,
  options: FaceViewOptions = {},
): FaceView {
  const settings = options.settings ?? DEFAULT_SETTINGS;
  const circle = options.circle ?? (settings.style === "standard" ? 64 : 40);
  const gap = options.gap ?? 8;
  const items = levelItems(tree, state, { ...circleNames(options), chain: options.chain !== undefined });
  const backItem = items.find((i) => i.kind === "back");
  const ringItems = items.filter((i) => i.kind !== "back");

  if (settings.style === "bar" || settings.style === "pill") {
    return {
      style: settings.style,
      layout: "row",
      side: 0,
      circle,
      tube: { x: 0, y: 0, width: 0 },
      ...(backItem === undefined ? {} : { back: fromItem(backItem, { x: 0, y: 0 }, circle) }),
      circles: ringItems.map((i) => fromItem(i, { x: 0, y: 0 }, circle)),
      page: 0,
      pages: 1,
    };
  }

  // One size for each level: the face holds the fullest level of the tree.
  const capacity = levelCapacity(tree, options.chain === undefined ? 0 : 1);
  const span = circle + gap;
  const fitOne = capacity < 2 ? 0 : span / (2 * Math.sin(Math.PI / capacity));
  const radius = Math.min(3 * circle, Math.max(2 * circle, fitOne));
  const twoRings = capacity > ringCapacity(radius, circle, gap);
  const side = 2 * (radius + (twoRings ? span : 0) + circle / 2 + gap);
  const tube = { x: 0, y: -circle * 0.35, width: 2 * (radius - circle / 2 - gap) };
  const back = backItem === undefined ? undefined : fromItem(backItem, { x: 0, y: circle * 0.5 }, circle * 0.8);

  if (isChainPath(state.path) && options.chain !== undefined) {
    const chain = chainItems(options.chain.ancestors, options.chain.target);
    const inner = side - 2 * gap;
    const spiral = settings.hierarchy === "spiral";
    const layout = spiral
      ? spiralLayout(chain.length, inner)
      : lineLayout(chain.length, inner, { view: options.lineView ?? LINE_VIEW_START });
    const circles = chain.map((c): FaceCircle => {
      const place = layout.places[spiral ? c.order : c.slot] ?? { x: 0, y: 0 };
      return {
        key: `chain:${c.index}`,
        kind: "ancestor",
        label: c.entry.label,
        ...(c.entry.icon === undefined ? {} : { icon: c.entry.icon }),
        current: c.current,
        disabled: false,
        size: layout.circle,
        x: place.x,
        y: place.y,
        chainIndex: c.index,
      };
    });
    // The chain fills the face: the tube and the back circle go to the rims.
    return {
      style: settings.style,
      layout: "ring",
      side,
      circle,
      tube: { x: 0, y: -side / 2 + circle * 0.3, width: side * 0.6 },
      ...(back === undefined ? {} : { back: { ...back, y: side / 2 - circle * 0.45 } }),
      circles,
      page: 0,
      pages: 1,
    };
  }

  const rings = ringSlots(ringItems.length, { radius, circle, gap, rings: 2 });
  const page = Math.min(Math.max(0, Math.floor(options.page ?? 0)), rings.pages - 1);
  const circles: FaceCircle[] = [];
  rings.slots.forEach((slot, i) => {
    const item = ringItems[i];
    if (item !== undefined && slot.page === page) circles.push(fromItem(item, slot, circle));
  });
  return {
    style: settings.style,
    layout: "ring",
    side,
    circle,
    tube,
    ...(back === undefined ? {} : { back }),
    circles,
    page,
    pages: rings.pages,
  };
}
